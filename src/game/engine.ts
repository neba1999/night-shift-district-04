import * as THREE from 'three';
import {
  buildWorldData,
  findNearestRoadPoint,
  getAudioZone,
  getCompassLabel,
  getDistrictName,
  sampleGroundHeight,
  type WorldConfig,
} from './worldData';
import {
  applyDeliveryDamage,
  BUST_DURATION,
  createInitialMissionState,
  EVADE_DURATION,
  getNearestPoliceDist,
  startCarDelivery,
  startStoreRobbery,
  startStreetRace,
  stepMissions,
  type MissionState,
  type PoliceCruiser,
  type RivalRacer,
} from './missions';
import {
  checkCheckpointHit,
  createInitialCarState,
  formatGear,
  speedMsToKmh,
  stepCarPhysics,
  type CarState,
  type ControlInput,
} from './physics';
import {
  advanceCheckpoint,
  createInitialProgress,
  ENVIRONMENT_ORDER,
  ENVIRONMENT_PRESETS,
  formatTime,
  getQualitySettings,
  loadBestLapTime,
  saveBestLapTime,
  type CameraMode,
  type EnvironmentPreset,
  type GamePhase,
  type HudSnapshot,
  type QualityPreset,
  type RunProgress,
} from './rules';
import { createEnvironmentMapForPreset } from './textures';
import { buildCarRig } from './carMesh';
import { buildNightCityWorld } from './worldBuilder';
import { GameAudio } from './audio';
import { createTrafficCars, stepTraffic, type TrafficCar } from './traffic';
import {
  createPedestrians,
  findNearestNpc,
  stepPedestrians,
  type PedestrianNpc,
} from './pedestrians';
import { buildPlayerCharacter } from './playerMesh';

export interface MinimapFrameState {
  carX: number;
  carZ: number;
  heading: number;
  activeCheckpointIndex: number;
  world: WorldConfig;
  traffic: TrafficCar[];
  activeMission: 'race' | 'robbery' | 'delivery' | null;
  raceGateIndex: number;
  rivals: RivalRacer[];
  police: PoliceCruiser[];
  wantedStars: number;
  deliveryStolen: boolean;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMinimapUpdate: (state: MinimapFrameState) => void;
  onContextLost: () => void;
}

interface Particle {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  growth: number;
  kind: 0 | 1 | 2; // 0: tire smoke, 1: boost ember, 2: checkpoint spark
}

const PARTICLE_POOL_SIZE = 140;
const SKID_POOL_SIZE = 280;
const SKID_MAX_AGE = 14;

// Pre-allocated scratch math helpers (zero GC inside frame loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camVel = new THREE.Vector3();
const _lookDesired = new THREE.Vector3();
const _camLookCurrent = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class NightShiftEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private world: WorldConfig;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private envMaps = new Map<EnvironmentPreset, THREE.Texture>();
  private carRig: ReturnType<typeof buildCarRig>;
  private playerRig: ReturnType<typeof buildPlayerCharacter>;
  private builtWorld: ReturnType<typeof buildNightCityWorld>;
  private audio = new GameAudio();
  private traffic: TrafficCar[] = [];
  private pedestrians: PedestrianNpc[] = [];

  // Particle ring buffer
  private particleMesh: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private particleCursor = 0;

  // Persistent fading tire skid marks ring buffer
  private skidMesh: THREE.InstancedMesh;
  private skidAges = new Float32Array(SKID_POOL_SIZE);
  private skidBasePos: { x: number; y: number; z: number; heading: number; slopePitch: number }[] = [];
  private skidCursor = 0;
  private skidAccum = 0;
  private currentDistrict = 'HUB 04 · Garage';

  // Game state
  private phase: GamePhase = 'title';
  private cameraMode: CameraMode = 'chase';
  private quality: QualityPreset = 'medium';
  private environment: EnvironmentPreset = 'day';
  private car: CarState;
  private progress: RunProgress;
  private missions: MissionState;
  private lastGearIndex = 0;
  private shiftBobTimer = 0;

  // On-foot exploration & NPC dialogue state
  private onFoot = false;
  private playerX = 0;
  private playerY = 0;
  private playerZ = 0;
  private playerVy = 0;
  private playerHeading = 0;
  private playerWalkPhase = 0;
  private playerGrounded = true;
  private footCamYaw = 0;
  private footCamPitch = 0.22;
  private isDraggingView = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private nearbyNpc: PedestrianNpc | null = null;
  private dialogue: { npcId: number; speaker: string; text: string; lineIdx: number } | null = null;

  // Input state
  private keys = new Set<string>();
  private input: ControlInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
    boost: false,
  };
  private clutchKickTimer = 0;

  // Loop & timing
  private frameId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private totalTime = 0;
  private hudEmitAccum = 0;
  private minimapEmitAccum = 0;
  private fpsSamples = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private trauma = 0;
  private toastText: string | null = null;
  private toastTimer = 0;
  private smokeAccum = 0;
  private boostSparkAccum = 0;
  private physicsAccum = 0;
  private readonly fixedDt = 1 / 60;
  private currentFov = 58;
  private lastBodyState = '';

  constructor(
    container: HTMLElement,
    initialPhase: GamePhase,
    initialQuality: QualityPreset,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.world = buildWorldData();
    this.isSoftwareGl = detectSoftwareGl();
    this.quality = initialQuality;
    this.phase = initialPhase;

    const params = new URLSearchParams(window.location.search);
    const envParam = params.get('env');
    if (envParam && (ENVIRONMENT_ORDER as string[]).includes(envParam)) {
      this.environment = envParam as EnvironmentPreset;
    }
    const qParam = params.get('quality');
    if (qParam === 'low' || qParam === 'medium' || qParam === 'high') {
      this.quality = qParam;
    }

    const bestLap = loadBestLapTime();
    let spawnX = this.world.spawn.x;
    let spawnZ = this.world.spawn.z;
    let spawnHeading = this.world.spawn.heading;
    const spotParam = params.get('spot');
    if (spotParam === 'bridge') {
      spawnX = 720;
      spawnZ = 0;
      spawnHeading = -Math.PI / 2; // facing east toward sandy beach & open ocean
    } else if (spotParam === 'beach') {
      spawnX = 968;
      spawnZ = -34;
      spawnHeading = Math.PI * 0.43; // facing west across golden sand, causeway & skyline
    } else if (spotParam === 'park') {
      spawnX = -16;
      spawnZ = -48;
      spawnHeading = Math.PI * 0.25; // facing north-west into lush Central City Park & duck pond
    } else if (spotParam === 'hill') {
      spawnX = -878;
      spawnZ = -18;
      spawnHeading = -Math.PI * 0.5; // perched at scenic Overlook facing east across skyline & bay
    } else if (spotParam === 'race') {
      spawnX = -142;
      spawnZ = 0;
      spawnHeading = Math.PI * 0.5; // facing west toward Blue Touge Sprint marker
    } else if (spotParam === 'robbery') {
      spawnX = 184;
      spawnZ = 158;
      spawnHeading = 0; // facing north directly at Red 24/7 Market storefront corner
    } else if (spotParam === 'delivery') {
      spawnX = 304;
      spawnZ = 320;
      spawnHeading = -Math.PI * 0.5; // facing Yellow Chop Shop parked pearl-gold coupe
    }
    this.car = createInitialCarState(spawnX, spawnZ, spawnHeading);
    this.progress = createInitialProgress(bestLap);
    this.missions = createInitialMissionState();

    // ---------------------------------------------------------------------
    // Renderer setup (tuned for smooth integrated graphics + software WebGL)
    // ---------------------------------------------------------------------
    const qSettings = getQualitySettings(this.quality, this.isSoftwareGl);
    this.renderer = new THREE.WebGLRenderer({
      antialias: qSettings.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, qSettings.pixelRatioCap)
    );
    this.renderer.shadowMap.enabled = qSettings.shadowsEnabled;
    this.renderer.shadowMap.type =
      this.quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;

    const rect = container.getBoundingClientRect();
    const width = Math.max(320, rect.width || window.innerWidth);
    const height = Math.max(240, rect.height || window.innerHeight);
    this.renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    // ---------------------------------------------------------------------
    // Scene, Fog, PMREM Environment Reflections
    // ---------------------------------------------------------------------
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xc1e1f2);
    this.scene.fog = new THREE.FogExp2(0xc1e1f2, qSettings.fogDensity);

    this.scene.environment = this.getOrCreateEnvMap(this.environment);

    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.25, 6500);
    this.camera.position.set(16, 8.5, 200);
    _camLookCurrent.set(0, 2.2, 160);
    this.traffic = createTrafficCars(this.world, 64);
    this.pedestrians = createPedestrians(this.world, 60);

    // ---------------------------------------------------------------------
    // 3-Point Dynamic Lighting Rig (updated live by EnvironmentPreset)
    // ---------------------------------------------------------------------
    const hemi = new THREE.HemisphereLight(0x7ca2e0, 0x3b2c20, 0.92);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    // Moon/sun directional key light with tight orthographic shadow frustum tracking the player
    const keyLight = new THREE.DirectionalLight(0xdceaff, 1.35);
    keyLight.position.set(45, 78, 35);
    keyLight.castShadow = qSettings.shadowsEnabled;
    keyLight.shadow.mapSize.set(qSettings.shadowMapSize, qSettings.shadowMapSize);
    const d = 46;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.camera.near = 18;
    keyLight.shadow.camera.far = 165;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
    this.scene.add(keyLight);
    this.scene.add(keyLight.target);
    this.keyLight = keyLight;

    // Horizon bounce rim fill
    const rimLight = new THREE.DirectionalLight(0xffb866, 0.48);
    rimLight.position.set(-60, 28, -90);
    this.scene.add(rimLight);
    this.rimLight = rimLight;

    // Single warm PointLight inside starting Garage Hub for authentic car sheen at spawn
    const hubLight = new THREE.PointLight(0xffbd59, 65, 65, 1.4);
    hubLight.position.set(this.world.garageCenter.x, 7.2, this.world.garageCenter.z - 6);
    this.scene.add(hubLight);

    // ---------------------------------------------------------------------
    // Build World, Hero BMW E36 & On-Foot Driver Character
    // ---------------------------------------------------------------------
    this.builtWorld = buildNightCityWorld(this.world, this.renderer);
    this.scene.add(this.builtWorld.group);

    this.carRig = buildCarRig();
    this.scene.add(this.carRig.root);
    this.syncCarVisual(0);

    this.playerRig = buildPlayerCharacter();
    this.playerRig.root.visible = false;
    this.scene.add(this.playerRig.root);

    this.applyEnvironmentState();
    this.applyQualityLook(qSettings);

    // ---------------------------------------------------------------------
    // Zero-GC Instanced Particle Ring Buffer (smoke, sparks, checkpoint bursts)
    // ---------------------------------------------------------------------
    const pGeo = new THREE.SphereGeometry(0.32, 6, 5);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, PARTICLE_POOL_SIZE);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 0,
        growth: 0,
        kind: 0,
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // Persistent fading tire skid marks ring buffer (InstancedMesh)
    const skidGeo = new THREE.PlaneGeometry(0.32, 0.92);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x0a0d12,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, SKID_POOL_SIZE);
    this.skidMesh.frustumCulled = false;
    for (let i = 0; i < SKID_POOL_SIZE; i++) {
      this.skidAges[i] = SKID_MAX_AGE + 1;
      this.skidBasePos.push({ x: 0, y: 0.048, z: 0, heading: 0, slopePitch: 0 });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.skidMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.skidMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Set initial camera cleanly
    if (this.phase === 'playing') {
      this.snapChaseCamera();
    }
    this.syncBodyState();
    this.emitHud();
    this.emitMinimap();

    // Events
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);

    this.lastTimeMs = performance.now();
    this.tick();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextLost();
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(320, rect.width || window.innerWidth);
    const height = Math.max(240, rect.height || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.syncInputFromKeys();
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.keys.clear();
      this.syncInputFromKeys();
    }
  };

  private syncInputFromKeys(): void {
    this.input.forward = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    this.input.backward = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    this.input.left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    this.input.right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    this.input.handbrake = this.keys.has('Space');
    this.input.boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (!this.onFoot || this.phase !== 'playing') return;
    this.isDraggingView = true;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.isDraggingView || !this.onFoot || this.phase !== 'playing') return;
    const dx = e.clientX - this.lastDragX;
    const dy = e.clientY - this.lastDragY;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
    this.footCamYaw -= dx * 0.0055;
    this.footCamPitch = Math.max(-0.15, Math.min(0.68, this.footCamPitch + dy * 0.004));
  };

  private handlePointerUp = (): void => {
    this.isDraggingView = false;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    // Prevent scrolling viewport with game keys
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }

    if (e.repeat) {
      this.keys.add(e.code);
      this.syncInputFromKeys();
      return;
    }

    this.audio.unlock();

    if (this.phase === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') {
        this.startShift();
        return;
      }
    }

    if (this.phase === 'gameover') {
      if (e.code === 'Enter' || e.code === 'Space') {
        this.startShift();
        return;
      }
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'playing') {
        this.setPaused(true);
        return;
      }
      if (this.phase === 'paused') {
        this.setPaused(false);
        return;
      }
    }

    if (e.code === 'KeyM') {
      this.toggleMute();
      return;
    }

    // Time-of-day & Weather quick hotkeys (T forward, Y backward)
    if (e.code === 'KeyT') {
      this.cycleEnvironment(1);
      return;
    }
    if (e.code === 'KeyY') {
      this.cycleEnvironment(-1);
      return;
    }

    if (this.phase === 'playing') {
      if (e.code === 'KeyC' && !this.onFoot) {
        this.toggleCamera();
        return;
      }
      if (e.code === 'KeyR' && !this.onFoot) {
        this.resetCarToNearestRoad();
        return;
      }
      if (e.code === 'KeyE') {
        this.toggleOnFoot();
        return;
      }
      if (e.code === 'KeyF' && this.onFoot) {
        this.talkToNearbyNpc();
        return;
      }
      // Clutch-kick feel on crisp Shift tap while steering
      if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !this.onFoot) {
        if (Math.abs(this.car.speed) > 8 && (this.input.left || this.input.right)) {
          this.clutchKickTimer = 0.24;
        }
      }
    }

    this.keys.add(e.code);
    this.syncInputFromKeys();
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    this.syncInputFromKeys();
  };

  // =========================================================================
  // Public Control API called by React UI buttons
  // =========================================================================

  startShift(): void {
    this.audio.unlock();
    this.keys.clear();
    this.syncInputFromKeys();
    this.car = createInitialCarState(
      this.world.spawn.x,
      this.world.spawn.z,
      this.world.spawn.heading
    );
    this.progress = createInitialProgress(loadBestLapTime());
    this.missions = createInitialMissionState();
    this.carRig.setPaintOverride(null);
    this.onFoot = false;
    this.playerRig.root.visible = false;
    this.dialogue = null;
    this.nearbyNpc = null;
    this.clutchKickTimer = 0;
    this.carRig.setCockpitVisible(this.cameraMode === 'cockpit');
    this.phase = 'playing';
    this.trauma = 0;
    this.toastText = 'Checkpoint 1 · Central Exchange';
    this.toastTimer = 2.4;
    this.snapChaseCamera();
    this.syncCarVisual(0);
    this.audio.setActive(true);
    this.syncBodyState();
    this.emitHud();
    this.emitMinimap();
  }

  returnToTitle(): void {
    this.keys.clear();
    this.syncInputFromKeys();
    this.onFoot = false;
    this.playerRig.root.visible = false;
    this.dialogue = null;
    this.carRig.setCockpitVisible(false);
    this.phase = 'title';
    this.audio.setActive(false);
    this.car = createInitialCarState(
      this.world.spawn.x,
      this.world.spawn.z,
      this.world.spawn.heading
    );
    this.syncCarVisual(0);
    this.syncBodyState();
    this.emitHud();
  }

  setPaused(paused: boolean): void {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    this.phase = paused ? 'paused' : 'playing';
    if (paused) {
      this.keys.clear();
      this.syncInputFromKeys();
    }
    this.audio.setActive(!paused && this.phase === 'playing' && !this.onFoot);
    this.syncBodyState();
    this.emitHud();
  }

  toggleCamera(): void {
    this.cameraMode =
      this.cameraMode === 'chase'
        ? 'hood'
        : this.cameraMode === 'hood'
        ? 'cockpit'
        : 'chase';
    this.carRig.setCockpitVisible(this.cameraMode === 'cockpit' && !this.onFoot);
    const label =
      this.cameraMode === 'cockpit'
        ? 'Cockpit View'
        : this.cameraMode === 'hood'
        ? 'Hood Camera'
        : 'Chase Camera';
    this.showToast(label, 1.4);
    this.emitHud();
  }

  setEnvironment(preset: EnvironmentPreset): void {
    this.environment = preset;
    this.applyEnvironmentState();
    const cfg = ENVIRONMENT_PRESETS[preset];
    this.showToast(`Weather · ${cfg.label}`, 1.6);
    this.emitHud();
  }

  cycleEnvironment(dir: 1 | -1 = 1): void {
    const idx = ENVIRONMENT_ORDER.indexOf(this.environment);
    const next = ENVIRONMENT_ORDER[(idx + dir + ENVIRONMENT_ORDER.length) % ENVIRONMENT_ORDER.length];
    this.setEnvironment(next);
  }

  private getOrCreateEnvMap(preset: EnvironmentPreset): THREE.Texture {
    const existing = this.envMaps.get(preset);
    if (existing) return existing;
    const env = ENVIRONMENT_PRESETS[preset];
    const tex = createEnvironmentMapForPreset(this.renderer, env);
    this.envMaps.set(preset, tex);
    return tex;
  }

  private applyQualityLook(q: ReturnType<typeof getQualitySettings>): void {
    const env = ENVIRONMENT_PRESETS[this.environment];
    this.builtWorld.setQualityLook({
      anisotropyCap: q.anisotropyCap,
      haloOpacityBoost: q.haloOpacityBoost,
      puddlesEnabled: q.puddlesEnabled,
      cloudsEnabled: q.cloudsEnabled,
      waterQuality: q.waterQuality,
      envMapIntensityMul: q.envMapIntensityMul * env.envIntensityMul,
    });
    this.carRig.setReflectionQuality(
      q.clearcoatStrength,
      q.envMapIntensityMul * env.envIntensityMul
    );
  }

  private applyEnvironmentState(): void {
    const env = ENVIRONMENT_PRESETS[this.environment];
    const q = getQualitySettings(this.quality, this.isSoftwareGl);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(env.fogColor);
    } else {
      this.scene.background = new THREE.Color(env.fogColor);
    }
    this.scene.environment = this.getOrCreateEnvMap(this.environment);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(env.fogColor);
      this.scene.fog.density = q.fogDensity * env.fogDensityMul;
    }
    this.renderer.toneMappingExposure = env.exposure;
    this.hemiLight.color.setHex(env.hemiSky);
    this.hemiLight.groundColor.setHex(env.hemiGround);
    this.hemiLight.intensity = env.hemiIntensity;
    this.keyLight.color.setHex(env.keyColor);
    this.keyLight.intensity = env.keyIntensity;
    this.rimLight.color.setHex(env.rimColor);
    this.rimLight.intensity = env.rimIntensity;
    this.carRig.setHeadlightsOn(env.headlightsOn);
    this.carRig.setMirrorSkyColors(env.skyHorizon, env.skyZenith);
    this.builtWorld.applyEnvironment(env);
    this.applyQualityLook(q);
  }

  toggleOnFoot(): void {
    // Allow stealing the rare parked Chop Shop coupe with [E] from either foot or beside it
    if (
      this.missions.activeMission === null &&
      this.missions.rareCoupeParked &&
      Math.hypot(
        (this.onFoot ? this.playerX : this.car.x) - this.missions.rareCoupeX,
        (this.onFoot ? this.playerZ : this.car.z) - this.missions.rareCoupeZ
      ) < 9.5
    ) {
      this.missions = startCarDelivery(this.missions);
      this.onFoot = false;
      this.playerRig.root.visible = false;
      this.car = createInitialCarState(
        this.missions.rareCoupeX,
        this.missions.rareCoupeZ,
        this.missions.rareCoupeHeading
      );
      this.carRig.setPaintOverride(0xf5c542);
      this.carRig.setCockpitVisible(this.cameraMode === 'cockpit');
      this.audio.setActive(true);
      this.audio.playDoorThud();
      this.showToast('Deliver Coupe to HUB 04 · GARAGE', 2.6);
      this.emitHud();
      return;
    }

    if (!this.onFoot) {
      if (Math.abs(this.car.speed) > 6.5) {
        this.showToast('Slow down to exit', 1.4);
        return;
      }
      // Step out driver-side (left) door
      const cosH = Math.cos(this.car.heading);
      const sinH = Math.sin(this.car.heading);
      this.playerX = this.car.x - cosH * 2.25;
      this.playerZ = this.car.z + sinH * 2.25;
      this.playerY = 0;
      this.playerVy = 0;
      this.playerGrounded = true;
      this.playerHeading = this.car.heading;
      this.footCamYaw = this.car.heading;
      this.footCamPitch = 0.22;
      this.car.vx *= 0.15;
      this.car.vz *= 0.15;
      this.car.speed = 0;
      this.onFoot = true;
      this.dialogue = null;
      this.carRig.setCockpitVisible(false);
      this.playerRig.root.visible = true;
      this.audio.playDoorThud();
      this.audio.setActive(false);
      this.showToast('On Foot · E to re-enter E36', 2.0);
      this.emitHud();
    } else {
      const distToCar = Math.hypot(this.playerX - this.car.x, this.playerZ - this.car.z);
      if (distToCar > 5.0) {
        this.showToast('Move closer to the E36', 1.4);
        return;
      }
      this.onFoot = false;
      this.dialogue = null;
      this.nearbyNpc = null;
      this.playerRig.root.visible = false;
      this.carRig.setCockpitVisible(this.cameraMode === 'cockpit');
      this.audio.playDoorThud();
      this.audio.setActive(this.phase === 'playing');
      this.showToast('Entered BMW E36 M3', 1.4);
      this.emitHud();
    }
  }

  talkToNearbyNpc(): void {
    // Check if player is inside the red Convenience Store Robbery marker first!
    const robMarker = this.world.missionMarkers.find((m) => m.kind === 'robbery');
    if (
      robMarker &&
      this.onFoot &&
      this.missions.activeMission === null &&
      Math.hypot(this.playerX - robMarker.x, this.playerZ - robMarker.z) <= robMarker.radius + 1.8
    ) {
      this.missions = startStoreRobbery(this.missions);
      this.audio.playAlarmChime();
      this.emitHud();
      return;
    }

    const npc = findNearestNpc(this.pedestrians, this.playerX, this.playerZ, 4.5);
    if (!npc) {
      this.dialogue = null;
      this.emitHud();
      return;
    }
    const nextIdx =
      this.dialogue && this.dialogue.npcId === npc.id
        ? (this.dialogue.lineIdx + 1) % npc.dialogue.length
        : 0;
    this.dialogue = {
      npcId: npc.id,
      speaker: npc.name,
      text: npc.dialogue[nextIdx],
      lineIdx: nextIdx,
    };
    // Turn NPC toward player
    npc.heading = Math.atan2(-(this.playerX - npc.x), -(this.playerZ - npc.z));
    this.emitHud();
  }

  resetCarToNearestRoad(): void {
    const targetCp = this.world.checkpoints[this.progress.nextCheckpointIndex];
    const snapped = findNearestRoadPoint(
      this.car.x,
      this.car.z,
      this.world.roadCoords,
      targetCp
    );
    this.car = createInitialCarState(snapped.x, snapped.z, snapped.heading);
    this.trauma = 0;
    this.snapChaseCamera();
    this.syncCarVisual(0);
    this.showToast('Reset to road', 1.3);
    this.emitHud();
    this.emitMinimap();
  }

  toggleMute(): boolean {
    this.audio.unlock();
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    return next;
  }

  isMuted(): boolean {
    return this.audio.isMuted();
  }

  setQuality(preset: QualityPreset): void {
    this.quality = preset;
    const q = getQualitySettings(preset, this.isSoftwareGl);
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, q.pixelRatioCap)
    );
    this.renderer.shadowMap.enabled = q.shadowsEnabled;
    this.renderer.shadowMap.type =
      preset === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.keyLight.castShadow = q.shadowsEnabled;
    if (q.shadowsEnabled && this.keyLight.shadow.mapSize.x !== q.shadowMapSize) {
      this.keyLight.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
    }
    this.renderer.shadowMap.needsUpdate = true;
    const env = ENVIRONMENT_PRESETS[this.environment];
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = q.fogDensity * env.fogDensityMul;
    }
    this.applyQualityLook(q);
    this.emitHud();
  }

  private showToast(text: string, duration = 2.0): void {
    this.toastText = text;
    this.toastTimer = duration;
  }

  private syncBodyState(): void {
    if (this.lastBodyState !== this.phase) {
      this.lastBodyState = this.phase;
      document.body.dataset.state = this.phase;
    }
  }

  private snapChaseCamera(): void {
    const sinH = Math.sin(this.car.heading);
    const cosH = Math.cos(this.car.heading);
    const fwdX = -sinH;
    const fwdZ = -cosH;
    const gy = this.car.groundY;
    this.camera.position.set(
      this.car.x - fwdX * 10.5,
      gy + 4.3,
      this.car.z - fwdZ * 10.5
    );
    _camVel.set(0, 0, 0);
    _camLookCurrent.set(this.car.x + fwdX * 12, gy + 1.8, this.car.z + fwdZ * 12);
    this.camera.lookAt(_camLookCurrent);
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale: number,
    growth: number,
    maxLife: number,
    kind: 0 | 1 | 2
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
    p.active = true;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.scale = scale;
    p.growth = growth;
    p.kind = kind;
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= Math.exp(-2.2 * dt);
      p.vz *= Math.exp(-2.2 * dt);
      if (p.kind === 2) {
        p.vy -= 14 * dt;
      }
      const norm = p.life / p.maxLife;
      const curScale = Math.max(0.01, (p.scale + (1 - norm) * p.growth) * (p.kind === 0 ? norm * 0.9 + 0.15 : norm));

      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(norm * 2.2, norm * 3.1, 0);
      _dummy.scale.setScalar(curScale);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);

      if (p.kind === 0) {
        _color.setRGB(0.66, 0.72, 0.82); // cool mist tire smoke
      } else if (p.kind === 1) {
        _color.setRGB(0.22, 0.82, 1.0); // boost spark cyan
      } else {
        _color.setRGB(0.18, 0.92, 0.98); // checkpoint burst
      }
      this.particleMesh.setColorAt(i, _color);
    }

    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private syncCarVisual(_dt: number): void {
    const car = this.car;
    this.carRig.root.position.set(car.x, car.groundY, car.z);
    this.carRig.root.rotation.y = car.heading;

    // Physics-driven spring-damper weight transfer pitch & cornering roll + hill slope normal!
    const rumbleSpeed = Math.min(1, Math.abs(car.speed) / 20);
    const curbHeave =
      car.surface === 'curb'
        ? Math.sin(this.totalTime * 46) * 0.032 * rumbleSpeed
        : car.surface === 'shoulder'
        ? Math.sin(this.totalTime * 34) * 0.048 * rumbleSpeed
        : 0;
    this.carRig.bodyGroup.position.y = curbHeave;
    this.carRig.bodyGroup.rotation.x = car.slopePitch + car.pitch;
    this.carRig.bodyGroup.rotation.z = car.slopeRoll + car.roll;

    // Front wheel steering & all-wheel spin
    for (let i = 0; i < this.carRig.frontPivots.length; i++) {
      this.carRig.frontPivots[i].rotation.y = car.steerAngle;
    }
    for (let i = 0; i < this.carRig.wheels.length; i++) {
      this.carRig.wheels[i].rotation.x = -car.wheelSpin;
    }

    // Dynamic crimson brake-light glow on braking, deceleration, or drift
    const glowAmt = Math.max(car.brakeIntensity, car.isDrifting ? 0.72 : 0);
    this.carRig.brakeLightMat.emissiveIntensity = 0.65 + glowAmt * 1.1;
    this.carRig.brakeGlowMat.opacity = 0.14 + glowAmt * 0.86;
    this.carRig.brakeRoadWashMat.opacity = 0.1 + glowAmt * 0.62;

    // Exhaust boost flames
    const flicker = 0.8 + Math.random() * 0.55;
    for (let i = 0; i < this.carRig.exhaustFlames.length; i++) {
      const f = this.carRig.exhaustFlames[i];
      f.visible = car.isBoosting && this.phase === 'playing';
      if (f.visible) {
        f.scale.set(1, 1, flicker * 1.15);
      }
    }

    // Keep shadow camera tightly centered over player (or E36 when driving)
    const focusX = this.onFoot ? this.playerX : car.x;
    const focusZ = this.onFoot ? this.playerZ : car.z;
    const focusY = this.onFoot ? sampleGroundHeight(focusX, focusZ) : car.groundY;
    const env = ENVIRONMENT_PRESETS[this.environment];
    if (this.keyLight.castShadow) {
      this.keyLight.target.position.set(focusX, focusY, focusZ);
      this.keyLight.position.set(
        focusX + env.keyOffset[0],
        focusY + env.keyOffset[1],
        focusZ + env.keyOffset[2]
      );
    }

    // Update cockpit steering wheel & backlit amber analog/digital gauge cluster (+ Fuel/Boost needle)
    this.carRig.updateCockpit(
      car.steerAngle,
      speedMsToKmh(car.speed),
      car.rpm,
      formatGear(car.gearIndex),
      car.boost
    );
  }

  private stampSkidPair(x: number, z: number, heading: number, slopePitch = 0): void {
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);
    for (const side of [-0.88, 0.88]) {
      const idx = this.skidCursor;
      this.skidCursor = (this.skidCursor + 1) % SKID_POOL_SIZE;
      const wx = x + cosH * side + sinH * 1.35;
      const wz = z - sinH * side + cosH * 1.35;
      const wy = sampleGroundHeight(wx, wz) + 0.052;
      this.skidAges[idx] = 0;
      const bp = this.skidBasePos[idx];
      bp.x = wx;
      bp.y = wy;
      bp.z = wz;
      bp.heading = heading;
      bp.slopePitch = slopePitch;
      _dummy.position.set(wx, wy, wz);
      _dummy.rotation.set(slopePitch, heading, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.skidMesh.setMatrixAt(idx, _dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  private updateSkids(dt: number): void {
    let dirty = false;
    for (let i = 0; i < SKID_POOL_SIZE; i++) {
      const age = this.skidAges[i];
      if (age > SKID_MAX_AGE) continue;
      dirty = true;
      const nextAge = age + dt;
      this.skidAges[i] = nextAge;
      if (nextAge >= SKID_MAX_AGE) {
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0);
      } else {
        const bp = this.skidBasePos[i];
        const fade = Math.max(0.05, 1 - nextAge / SKID_MAX_AGE);
        _dummy.position.set(bp.x, bp.y, bp.z);
        _dummy.rotation.set(bp.slopePitch, bp.heading, 0);
        _dummy.scale.set(fade, 1, 1);
      }
      _dummy.updateMatrix();
      this.skidMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (dirty) this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  private updateOnFoot(dt: number): void {
    // Allow Arrow keys to orbit camera yaw smoothly on foot
    if (this.keys.has('ArrowLeft')) this.footCamYaw += 2.1 * dt;
    if (this.keys.has('ArrowRight')) this.footCamYaw -= 2.1 * dt;

    const moveF = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const moveR = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    const sinY = Math.sin(this.footCamYaw);
    const cosY = Math.cos(this.footCamYaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    let vx = fwdX * moveF + rightX * moveR;
    let vz = fwdZ * moveF + rightZ * moveR;
    const mag = Math.hypot(vx, vz);
    const walkSpeed = sprint ? 9.5 : 4.8;

    if (mag > 0.01) {
      vx = (vx / mag) * walkSpeed;
      vz = (vz / mag) * walkSpeed;
      this.playerHeading = Math.atan2(-vx, -vz);
      this.playerWalkPhase += dt * (sprint ? 12.5 : 8.5);
    }

    let nextX = this.playerX + vx * dt;
    let nextZ = this.playerZ + vz * dt;
    const lim = this.world.boundaryHalfSize - 1.5;
    const cw = this.world.causeway;
    const bh = this.world.beach;
    // Allow walking onto west coastal hill & park pathways cleanly
    const wh = this.world.westHill;
    const onHillFoot = nextX < -lim + 4 && Math.abs(nextZ) <= wh.maxZ;
    const onBeach = nextX >= bh.minX - 2;
    const inBridgeCorridor =
      Math.abs(nextZ - cw.centerZ) <= cw.halfWidth - 1.0 &&
      nextX >= lim - 2 &&
      nextX <= bh.minX + 6;
    if (onBeach) {
      nextX = Math.max(bh.minX - 2, Math.min(bh.maxX - 16, nextX));
      nextZ = Math.max(bh.minZ + 8, Math.min(bh.maxZ - 8, nextZ));
    } else if (inBridgeCorridor) {
      nextX = Math.max(-lim, Math.min(bh.maxX - 16, nextX));
      nextZ = Math.max(cw.centerZ - cw.halfWidth + 1.0, Math.min(cw.centerZ + cw.halfWidth - 1.0, nextZ));
    } else if (onHillFoot) {
      nextX = Math.max(wh.minX + 36, Math.min(-lim + 4, nextX));
      nextZ = Math.max(-wh.maxZ + 44, Math.min(wh.maxZ - 44, nextZ));
    } else {
      const inWestGap = Math.abs(nextZ - wh.gapZ) <= wh.gapHalfWidth - 1.2;
      nextX = Math.max(inWestGap ? wh.minX + 36 : -lim, Math.min(lim, nextX));
      nextZ = Math.max(-lim, Math.min(lim, nextZ));
    }

    // Keep player out of buildings
    const pr = 0.55;
    for (let i = 0; i < this.world.colliders.length; i++) {
      const box = this.world.colliders[i];
      if (nextX + pr < box.minX || nextX - pr > box.maxX || nextZ + pr < box.minZ || nextZ - pr > box.maxZ) {
        continue;
      }
      const cx = Math.max(box.minX, Math.min(nextX, box.maxX));
      const cz = Math.max(box.minZ, Math.min(nextZ, box.maxZ));
      const dx = nextX - cx;
      const dz = nextZ - cz;
      const d = Math.hypot(dx, dz);
      if (d < pr && d > 0.001) {
        nextX += (dx / d) * (pr - d);
        nextZ += (dz / d) * (pr - d);
      }
    }

    this.playerX = nextX;
    this.playerZ = nextZ;

    // Jump & gravity
    if (this.keys.has('Space') && this.playerGrounded) {
      this.playerVy = 6.2;
      this.playerGrounded = false;
    }
    if (!this.playerGrounded) {
      this.playerVy -= 18 * dt;
      this.playerY += this.playerVy * dt;
      if (this.playerY <= 0) {
        this.playerY = 0;
        this.playerVy = 0;
        this.playerGrounded = true;
      }
    }

    // Hill elevation or slight step-up onto raised sidewalks
    const onCoastOrBridge = this.playerX > this.world.boundaryHalfSize - 2;
    const hillY = sampleGroundHeight(this.playerX, this.playerZ);
    const onSidewalk =
      !onCoastOrBridge &&
      this.playerX >= -this.world.boundaryHalfSize &&
      (Math.abs(this.playerX - Math.round(this.playerX / 160) * 160) > 12 ||
        Math.abs(this.playerZ - Math.round(this.playerZ / 160) * 160) > 12);
    const groundY = hillY > 0 ? hillY : onSidewalk ? 0.22 : 0.0;

    this.playerRig.root.position.set(this.playerX, groundY + this.playerY, this.playerZ);
    this.playerRig.root.rotation.y = this.playerHeading;
    this.playerRig.updatePose(this.playerWalkPhase, mag > 0.01 ? (sprint ? 1.2 : 0.85) : 0, this.playerGrounded);

    // Check nearby NPCs for [F] Talk prompt & auto-clear distant dialogue
    this.nearbyNpc = findNearestNpc(this.pedestrians, this.playerX, this.playerZ, 4.5);
    if (this.dialogue) {
      const talkingNpc = this.pedestrians.find((n) => n.id === this.dialogue!.npcId);
      if (!talkingNpc || Math.hypot(talkingNpc.x - this.playerX, talkingNpc.z - this.playerZ) > 6.8) {
        this.dialogue = null;
      }
    }
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'title') {
      // Smooth cinematic angle placing HUB 04 · GARAGE to the right-center, leaving calm sky under top-left title lockup
      const t = this.totalTime * 0.14;
      const camX = this.car.x - 10.8 + Math.sin(t * 0.65) * 3.8;
      const camZ = this.car.z - 21.0 + Math.cos(t * 0.5) * 2.2;
      const camY = 4.2 + Math.sin(t * 0.45) * 0.4;

      this.camera.position.set(camX, camY, camZ);
      _camLookCurrent.set(this.car.x + 1.5, 3.6, this.car.z + 12);
      this.camera.lookAt(_camLookCurrent);
      return;
    }

    // Third-person orbit camera when walking outside the E36
    if (this.onFoot) {
      const targetFov = 60;
      if (Math.abs(this.currentFov - targetFov) > 0.05) {
        this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-8 * dt));
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }
      const dist = 5.6;
      const sinY = Math.sin(this.footCamYaw);
      const cosY = Math.cos(this.footCamYaw);
      const cosP = Math.cos(this.footCamPitch);
      const sinP = Math.sin(this.footCamPitch);
      const footGY = sampleGroundHeight(this.playerX, this.playerZ);
      _camDesired.set(
        this.playerX + sinY * cosP * dist,
        footGY + 1.7 + sinP * dist,
        this.playerZ + cosY * cosP * dist
      );
      _lookDesired.set(this.playerX, footGY + 1.55 + this.playerY, this.playerZ);
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-12 * dt));
      _camLookCurrent.lerp(_lookDesired, 1 - Math.exp(-15 * dt));
      this.camera.lookAt(_camLookCurrent);
      return;
    }

    const car = this.car;
    const sinH = Math.sin(car.heading);
    const cosH = Math.cos(car.heading);
    const fwdX = -sinH;
    const fwdZ = -cosH;
    const rightX = cosH;
    const rightZ = -sinH;

    // Speed-sensitive FOV kick (widens briskly under boost, tightens slightly on hard braking)
    const speedRatio = Math.min(1, Math.abs(car.speed) / 68);
    const brakeFovOffset = -car.brakeIntensity * 2.2;
    const targetFov =
      this.cameraMode === 'cockpit'
        ? 75 + speedRatio * 9 + (car.isBoosting ? 5 : 0) + brakeFovOffset
        : this.cameraMode === 'hood'
        ? 66 + speedRatio * 14 + (car.isBoosting ? 7 : 0) + brakeFovOffset
        : 58 + speedRatio * 12 + (car.isBoosting ? 8 : 0) + brakeFovOffset;
    this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-7.5 * dt));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Decaying trauma camera shake
    let shakeX = 0;
    let shakeY = 0;
    if (this.trauma > 0.005) {
      const amt = this.trauma * this.trauma * 0.55;
      shakeX = (Math.random() * 2 - 1) * amt;
      shakeY = (Math.random() * 2 - 1) * amt;
      this.trauma = Math.max(0, this.trauma - dt * 1.8);
    }

    // Subtle surface rumble vibration (curbs / shoulders)
    const surfRumble =
      car.surface === 'curb'
        ? Math.min(1, Math.abs(car.speed) / 22) * 0.045
        : car.surface === 'shoulder'
        ? Math.min(1, Math.abs(car.speed) / 18) * 0.068
        : 0;

    const carGroundY = car.groundY;
    if (this.cameraMode === 'cockpit') {
      // 1st-person driver's seat inside LHD BMW E36 M3 with realistic head-bob (braking, shifts, hill climb)
      const rpmVibNorm = Math.max(0, (car.rpm - 4600) / 3000);
      const vibAmp = rpmVibNorm * rpmVibNorm * 0.01 + surfRumble * 0.35;
      const vibX = Math.sin(this.totalTime * 58) * vibAmp;
      const vibY = Math.cos(this.totalTime * 81) * vibAmp;
      const shiftKick = this.shiftBobTimer > 0 ? Math.sin(this.shiftBobTimer * 28) * 0.032 : 0;
      const brakeBob = car.brakeIntensity * -0.025;
      const climbBob = Math.sin(car.slopePitch) * 0.05;
      // Local driver eye position pulled back slightly to frame wheel, cluster, center console & mirror
      const lx = -0.26;
      const lz = 0.34;
      const eyeX = car.x + rightX * (lx + vibX) - fwdX * lz + shakeX * 0.16;
      const eyeZ = car.z + rightZ * (lx + vibX) - fwdZ * lz;
      const eyeY = carGroundY + 1.13 + vibY + brakeBob + shiftKick + climbBob - car.pitch * 0.65 + shakeY * 0.16;

      this.camera.position.set(eyeX, eyeY, eyeZ);
      _lookDesired.set(
        car.x + rightX * (-0.08 + car.steerAngle * 0.25) + fwdX * 32,
        carGroundY + 0.85 + Math.sin(car.slopePitch) * 32 - car.pitch * 2.1 + shiftKick * 2.4,
        car.z + rightZ * (-0.08 + car.steerAngle * 0.25) + fwdZ * 32
      );
      this.camera.lookAt(_lookDesired);
      return;
    }

    if (this.cameraMode === 'hood') {
      // Hood/bumper camera with high-RPM micro-vibration, curb rumble & braking pitch dive
      const rpmVibNorm = Math.max(0, (car.rpm - 4800) / 2800);
      const vibAmp = rpmVibNorm * rpmVibNorm * 0.022 + surfRumble;
      const vibX = Math.sin(this.totalTime * 62) * vibAmp;
      const vibY = Math.cos(this.totalTime * 87) * vibAmp;
      const diveDrop = Math.min(0.14, Math.max(-0.08, -car.pitch * 2.2));

      this.camera.position.set(
        car.x + fwdX * 1.95 + rightX * vibX + shakeX * 0.35,
        carGroundY + 1.26 - diveDrop + vibY + shakeY * 0.35,
        car.z + fwdZ * 1.95 + rightZ * vibX
      );
      _lookDesired.set(
        car.x + fwdX * 44 + rightX * (car.lateralSpeed * 0.14 + vibX * 2.5),
        carGroundY + 1.16 + Math.sin(car.slopePitch) * 44 - diveDrop * 1.8,
        car.z + fwdZ * 44 + rightZ * (car.lateralSpeed * 0.14 + vibX * 2.5)
      );
      this.camera.lookAt(_lookDesired);
      return;
    }

    // Damped spring-arm chase camera with speed pull-back, braking dive, slope height & drift swing
    const accelPull = Math.max(-0.95, Math.min(1.15, car.longAccel * 0.032));
    const brakeDive = car.brakeIntensity * 0.42;
    const chaseDist = 9.9 + speedRatio * 1.7 + accelPull + (car.isBoosting ? 0.85 : 0);
    const chaseHeight = carGroundY + 4.1 + speedRatio * 0.42 - brakeDive;

    _camDesired.set(
      car.x - fwdX * chaseDist + rightX * (car.lateralSpeed * 0.11) + shakeX,
      Math.max(carGroundY + 2.2, chaseHeight + shakeY + Math.sin(this.totalTime * 42) * surfRumble * 0.8),
      car.z - fwdZ * chaseDist + rightZ * (car.lateralSpeed * 0.11)
    );
    _lookDesired.set(
      car.x + fwdX * 13.5,
      carGroundY + 1.72 - brakeDive * 0.55 + Math.sin(car.slopePitch) * 5.0,
      car.z + fwdZ * 13.5
    );

    // Second-order critically damped spring-arm integration (zero GC)
    const stiffness = 68;
    const damping = 15.2;
    _vec3A.copy(_camDesired).sub(this.camera.position).multiplyScalar(stiffness);
    _vec3B.copy(_camVel).multiplyScalar(damping);
    _vec3A.sub(_vec3B);
    _camVel.addScaledVector(_vec3A, dt);
    this.camera.position.addScaledVector(_camVel, dt);

    // Guard against lagging wildly far after sudden reset
    if (this.camera.position.distanceToSquared(_camDesired) > 225) {
      this.camera.position.copy(_camDesired);
      _camVel.set(0, 0, 0);
    }

    const lookAlpha = 1 - Math.exp(-13.5 * dt);
    _camLookCurrent.lerp(_lookDesired, lookAlpha);
    this.camera.lookAt(_camLookCurrent);
  }

  private emitHud(): void {
    const activeCp = this.world.checkpoints[this.progress.nextCheckpointIndex];
    const speedKmh = speedMsToKmh(this.car.speed);
    const px = this.onFoot ? this.playerX : this.car.x;
    const pz = this.onFoot ? this.playerZ : this.car.z;
    const distToCar = this.onFoot
      ? Math.hypot(this.playerX - this.car.x, this.playerZ - this.car.z)
      : 0;

    // Contextual mission interaction prompt
    let missionPrompt: string | null = null;
    if (this.missions.activeMission === null) {
      const rob = this.world.missionMarkers.find((m) => m.kind === 'robbery');
      if (this.onFoot && rob && Math.hypot(px - rob.x, pz - rob.z) <= rob.radius + 1.8) {
        missionPrompt = '[F] Rob Corner Market ($1,500)';
      } else if (
        this.missions.rareCoupeParked &&
        Math.hypot(px - this.missions.rareCoupeX, pz - this.missions.rareCoupeZ) < 9.5
      ) {
        missionPrompt = '[E] Steal Rare Coupe ($1,200)';
      }
    }

    let missionLabel: string | null = null;
    let missionProgress = 0;
    if (this.missions.activeMission === 'robbery') {
      if (this.missions.robberyActive) {
        missionLabel = `HOLD-UP · ${(this.missions.robberyDuration - this.missions.robberyTimer).toFixed(1)}s`;
        missionProgress = Math.min(1, this.missions.robberyTimer / this.missions.robberyDuration);
      } else if (this.missions.robberyLootPending > 0) {
        missionLabel = 'ESCAPE TO HUB 04 · GARAGE';
        missionProgress = 1;
      }
    } else if (this.missions.activeMission === 'race') {
      const gTotal = this.world.raceCheckpoints.length;
      const gIdx = Math.min(gTotal - 1, this.missions.raceGateIndex);
      missionLabel = `RACE · ${this.missions.racePlace === 1 ? '1ST' : this.missions.racePlace === 2 ? '2ND' : '3RD'} · GATE ${this.missions.raceGateIndex + 1}/${gTotal} (${this.world.raceCheckpoints[gIdx].label})`;
      missionProgress = this.missions.raceGateIndex / gTotal;
    } else if (this.missions.activeMission === 'delivery') {
      missionLabel = `DELIVER COUPE · HUB 04 (${this.missions.deliveryHealth}%)`;
      missionProgress = this.missions.deliveryHealth / 100;
    }

    this.callbacks.onHudUpdate({
      phase: this.phase,
      speedKmh,
      gear: formatGear(this.car.gearIndex),
      rpm: Math.round(this.car.rpm),
      surface: this.car.surface,
      boost: Math.round(this.car.boost),
      isBoosting: this.car.isBoosting,
      isDrifting: this.car.isDrifting,
      driftAngleDeg: this.car.driftAngleDeg,
      cameraMode: this.cameraMode,
      environment: this.environment,
      onFoot: this.onFoot,
      canExitVehicle: !this.onFoot && Math.abs(this.car.speed) < 6.5,
      canEnterVehicle: this.onFoot && distToCar <= 5.0,
      nearbyNpcName: this.onFoot && this.nearbyNpc ? this.nearbyNpc.name : null,
      dialogue: this.dialogue
        ? { speaker: this.dialogue.speaker, text: this.dialogue.text }
        : null,
      lap: this.progress.lap,
      totalLaps: this.progress.totalLaps,
      checkpointCleared: this.progress.checkpointsClearedInLap,
      checkpointsCount: this.progress.checkpointsCount,
      elapsedTime: this.progress.elapsedTime,
      bestLapTime: this.progress.bestLapTime,
      lastLapTime: this.progress.lastLapTime,
      lastCheckpointLabel: activeCp.label,
      fps: this.currentFps,
      toastText: this.toastText,
      cash: this.missions.cash,
      wantedStars: this.missions.wantedStars,
      activeMission: this.missions.activeMission,
      missionLabel,
      missionProgress,
      racePlace: this.missions.racePlace,
      deliveryHealth: this.missions.deliveryHealth,
      missionPrompt,
      missionBanner: this.missions.banner
        ? {
            title: this.missions.banner.title,
            subtitle: this.missions.banner.subtitle,
            tone: this.missions.banner.tone,
          }
        : null,
      districtName: this.currentDistrict,
      compass: getCompassLabel(this.onFoot ? this.playerHeading : this.car.heading),
      evadeProgress: Math.min(1, this.missions.evadeTimer / EVADE_DURATION),
      bustProgress: Math.min(1, this.missions.bustTimer / BUST_DURATION),
    });
  }

  private emitMinimap(): void {
    this.callbacks.onMinimapUpdate({
      carX: this.onFoot ? this.playerX : this.car.x,
      carZ: this.onFoot ? this.playerZ : this.car.z,
      heading: this.onFoot ? this.playerHeading : this.car.heading,
      activeCheckpointIndex: this.progress.nextCheckpointIndex,
      world: this.world,
      traffic: this.traffic,
      activeMission: this.missions.activeMission,
      raceGateIndex: this.missions.raceGateIndex,
      rivals: this.missions.rivals,
      police: this.missions.police,
      wantedStars: this.missions.wantedStars,
      deliveryStolen: this.missions.deliveryStolen,
    });
  }

  // Software WebGL safe frame pacing (exact threejs skill pattern)
  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTimeMs) / 1000;
    this.lastTimeMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.totalTime += dt;

    // Smooth FPS readout (clamped from software wait pauses)
    if (rawDt > 0 && rawDt < 0.25) {
      this.fpsSamples++;
      this.fpsAccum += rawDt;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.round(this.fpsSamples / this.fpsAccum);
        this.fpsSamples = 0;
        this.fpsAccum = 0;
      }
    }

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastText = null;
      }
    }

    if (this.clutchKickTimer > 0) {
      this.clutchKickTimer = Math.max(0, this.clutchKickTimer - dt);
    }

    const env = ENVIRONMENT_PRESETS[this.environment];

    if (this.phase === 'playing') {
      this.progress.elapsedTime += dt;
      if (this.onFoot) {
        this.updateOnFoot(dt);
      } else {
        // Fixed-timestep physics accumulator (1/60s, max 3 substeps) for rock-solid drift & steering
        this.physicsAccum = Math.min(this.physicsAccum + dt, this.fixedDt * 3);
        let substeps = 0;
        let hitWall = false;
        let maxHit = 0;
        while (this.physicsAccum >= this.fixedDt && substeps < 3) {
          this.car = stepCarPhysics(
            this.car,
            this.input,
            this.fixedDt,
            this.world.colliders,
            this.world.boundaryHalfSize,
            this.world.roadCoords,
            env.tireGripMul,
            this.clutchKickTimer > 0,
            {
              causeway: this.world.causeway,
              beach: this.world.beach,
              westHill: this.world.westHill,
            }
          );
          if (this.car.collided) {
            hitWall = true;
            if (this.car.collisionImpulse > maxHit) maxHit = this.car.collisionImpulse;
          }
          this.physicsAccum -= this.fixedDt;
          substeps++;
        }

        // Trigger brief cockpit head-bob jolt on upshift
        if (this.car.gearIndex > this.lastGearIndex && this.car.gearIndex > 1) {
          this.shiftBobTimer = 0.22;
        }
        this.lastGearIndex = this.car.gearIndex;
        if (this.shiftBobTimer > 0) this.shiftBobTimer = Math.max(0, this.shiftBobTimer - dt);

        if (hitWall && maxHit > 0.16) {
          this.trauma = Math.min(1, this.trauma + maxHit * 0.68);
          this.audio.playImpact(maxHit);
          if (this.missions.deliveryStolen) {
            this.missions = applyDeliveryDamage(this.missions, maxHit);
          }
        }

        // Drive into Blue Street Race marker to launch Touge Sprint vs 2 rivals!
        if (this.missions.activeMission === null) {
          const raceMarker = this.world.missionMarkers.find((m) => m.kind === 'race');
          if (
            raceMarker &&
            Math.hypot(this.car.x - raceMarker.x, this.car.z - raceMarker.z) <= raceMarker.radius
          ) {
            this.missions = startStreetRace(this.missions, raceMarker.x, raceMarker.z);
            this.audio.playCheckpoint(false);
            this.emitHud();
          }
        }

        // Check active checkpoint trigger
        const targetCp = this.world.checkpoints[this.progress.nextCheckpointIndex];
        if (checkCheckpointHit(this.car.x, this.car.z, targetCp)) {
          const res = advanceCheckpoint(this.progress);
          this.progress = res.progress;

          // Burst of glowing particles on checkpoint pass
          for (let i = 0; i < 18; i++) {
            const ang = (i / 18) * Math.PI * 2;
            const spd = 6 + Math.random() * 14;
            this.spawnParticle(
              targetCp.x,
              1.4,
              targetCp.z,
              Math.cos(ang) * spd,
              6 + Math.random() * 8,
              Math.sin(ang) * spd,
              0.7,
              0.3,
              0.65 + Math.random() * 0.35,
              2
            );
          }

          if (res.newBestLap && this.progress.bestLapTime !== null) {
            saveBestLapTime(this.progress.bestLapTime);
          }

          this.audio.playCheckpoint(res.completedLap);

          if (res.finishedRun) {
            this.phase = 'gameover';
            this.audio.setActive(false);
            this.syncBodyState();
            this.emitHud();
            this.emitMinimap();
          } else if (res.completedLap) {
            const tag = res.newBestLap ? ' · New Best Lap' : '';
            this.showToast(`Lap ${this.progress.lap - 1} · ${formatTime(this.progress.lastLapTime)}${tag}`, 2.8);
            this.emitHud();
          } else {
            const nextCp = this.world.checkpoints[this.progress.nextCheckpointIndex];
            this.showToast(`Next · ${nextCp.label}`, 2.0);
            this.emitHud();
          }
        }

        // Drift tire smoke puffs + persistent fading rubber skid marks
        if (this.car.isDrifting && this.car.driftIntensity > 0.2) {
          this.smokeAccum += dt;
          if (this.smokeAccum >= 0.032) {
            this.smokeAccum = 0;
            const sinH = Math.sin(this.car.heading);
            const cosH = Math.cos(this.car.heading);
            for (const side of [-0.92, 0.92]) {
              const wx = this.car.x + cosH * side + sinH * 1.35;
              const wz = this.car.z - sinH * side + cosH * 1.35;
              this.spawnParticle(
                wx,
                0.28,
                wz,
                (Math.random() - 0.5) * 1.8,
                0.8 + Math.random() * 1.2,
                (Math.random() - 0.5) * 1.8,
                0.65,
                1.65,
                0.55 + Math.random() * 0.25,
                0
              );
            }
          }
        }

        if ((this.car.isDrifting && this.car.driftIntensity > 0.16) || (this.car.isBraking && Math.abs(this.car.speed) > 10)) {
          this.skidAccum += dt;
          if (this.skidAccum >= 0.045) {
            this.skidAccum = 0;
            this.stampSkidPair(this.car.x, this.car.z, this.car.heading, this.car.slopePitch);
          }
        }

        // Boost exhaust embers
        if (this.car.isBoosting) {
          this.boostSparkAccum += dt;
          if (this.boostSparkAccum >= 0.025) {
            this.boostSparkAccum = 0;
            const sinH = Math.sin(this.car.heading);
            const cosH = Math.cos(this.car.heading);
            for (const side of [-0.46, 0.46]) {
              const ex = this.car.x + cosH * side + sinH * 2.4;
              const ez = this.car.z - sinH * side + cosH * 2.4;
              this.spawnParticle(
                ex,
                0.32,
                ez,
                sinH * 6 + (Math.random() - 0.5) * 2,
                (Math.random() - 0.3) * 1.2,
                cosH * 6 + (Math.random() - 0.5) * 2,
                0.42,
                -0.1,
                0.22,
                1
              );
            }
          }
        }

        this.audio.update(
          this.car.speed,
          this.car.driftIntensity,
          this.car.isBoosting,
          this.input.forward,
          this.car.rpm,
          this.car.rearSlipAngle
        );
      }

      // Update Open-World Missions (Street Race, Robbery, Chop Shop, Police Chase)
      const pxNow = this.onFoot ? this.playerX : this.car.x;
      const pzNow = this.onFoot ? this.playerZ : this.car.z;
      const nextDistrict = getDistrictName(pxNow, pzNow);
      if (nextDistrict !== this.currentDistrict) {
        this.currentDistrict = nextDistrict;
        if (this.toastTimer <= 0 && !this.missions.banner) {
          this.showToast(nextDistrict, 1.8);
        }
      }
      const robMarker = this.world.missionMarkers.find((m) => m.kind === 'robbery') ?? {
        x: 184,
        z: 143,
      };
      this.missions = stepMissions(
        this.missions,
        dt,
        pxNow,
        pzNow,
        this.onFoot,
        robMarker,
        this.world.raceCheckpoints,
        this.world.colliders,
        this.onFoot ? 0 : Math.abs(this.car.speed)
      );
      if (this.missions.lastEvent === 'robbery_grabbed') {
        this.audio.playCashRegister();
        this.audio.playAlarmChime();
      } else if (
        this.missions.lastEvent === 'mission_passed' ||
        this.missions.lastEvent === 'race_finish' ||
        this.missions.lastEvent === 'evaded'
      ) {
        this.audio.playCashRegister();
        if (!this.missions.deliveryStolen) {
          this.carRig.setPaintOverride(null);
        }
      } else if (this.missions.lastEvent === 'busted') {
        this.audio.playAlarmChime();
        this.onFoot = false;
        this.playerRig.root.visible = false;
        this.dialogue = null;
        this.car = createInitialCarState(
          this.world.spawn.x,
          this.world.spawn.z,
          this.world.spawn.heading
        );
        this.carRig.setPaintOverride(null);
        this.snapChaseCamera();
        this.audio.setActive(this.phase === 'playing');
      } else if (this.missions.lastEvent === 'race_gate') {
        this.audio.playCheckpoint(false);
      }

      // Real-time spatial ambience crossfading + police siren proximity
      this.audio.updateAmbience(this.environment, getAudioZone(pxNow, pzNow), dt);
      this.audio.updatePoliceSiren(
        getNearestPoliceDist(this.missions, pxNow, pzNow),
        this.missions.wantedStars > 0,
        dt
      );
    }

    // Step live ambient city traffic with real mass-based momentum collisions, brake dive & lane recovery
    const activePlayerX = this.phase === 'playing' ? (this.onFoot ? this.playerX : this.car.x) : 99999;
    const activePlayerZ = this.phase === 'playing' ? (this.onFoot ? this.playerZ : this.car.z) : 99999;
    const trafficRes = stepTraffic(
      this.traffic,
      dt,
      this.world,
      activePlayerX,
      activePlayerZ,
      this.totalTime,
      this.onFoot ? 0 : this.car.vx,
      this.onFoot ? 0 : this.car.vz,
      1420
    );
    if (trafficRes.honk && this.phase === 'playing') {
      this.audio.playHorn();
    }
    if (trafficRes.hit && this.phase === 'playing' && !this.onFoot) {
      this.car.x += trafficRes.pushX;
      this.car.z += trafficRes.pushZ;
      this.car.vx += trafficRes.impulseVx;
      this.car.vz += trafficRes.impulseVz;
      this.car.vx *= 0.92;
      this.car.vz *= 0.92;
      this.car.angularVelocity *= 0.65;
      if (trafficRes.hitStrength > 0.14) {
        this.trauma = Math.min(1, this.trauma + trafficRes.hitStrength * 0.55);
        this.audio.playImpact(trafficRes.hitStrength * 0.85);
        if (this.missions.deliveryStolen) {
          this.missions = applyDeliveryDamage(this.missions, trafficRes.hitStrength);
        }
      }
    }

    // Step sidewalk NPCs (dodging approaching E36 & pausing during conversation)
    stepPedestrians(
      this.pedestrians,
      dt,
      this.car.x,
      this.car.z,
      Math.abs(this.car.speed),
      this.dialogue ? this.dialogue.npcId : null
    );

    this.syncCarVisual(dt);
    this.updateParticles(dt);
    this.updateSkids(dt);
    this.builtWorld.updateCheckpoints(this.progress.nextCheckpointIndex, this.totalTime);
    this.builtWorld.updateWater(this.totalTime);
    this.builtWorld.updateLivingCity(this.totalTime, this.traffic);
    this.builtWorld.updatePedestrians(this.pedestrians, this.totalTime);
    this.builtWorld.updateMissions(
      this.totalTime,
      this.missions.activeMission,
      this.missions.raceGateIndex,
      this.missions.rareCoupeParked,
      this.missions.rareCoupeX,
      this.missions.rareCoupeZ,
      this.missions.rareCoupeHeading,
      this.missions.rivals,
      this.missions.police
    );
    this.builtWorld.updateRain(
      dt,
      this.onFoot ? this.playerX : this.car.x,
      this.onFoot ? this.playerZ : this.car.z,
      env.rainEnabled
    );
    this.updateCamera(dt);

    // Throttled HUD & Minimap updates (~10Hz / ~16Hz) so React never runs at 60Hz
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.095) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    this.minimapEmitAccum += dt;
    if (this.minimapEmitAccum >= 0.055 && this.phase === 'playing') {
      this.minimapEmitAccum = 0;
      this.emitMinimap();
    }

    this.renderer.render(this.scene, this.camera);

    // Always schedule next tick via afterDraw on software WebGL
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);

    this.audio.dispose();
    this.builtWorld.dispose();
    this.carRig.dispose();
    this.playerRig.dispose();
    this.envMaps.forEach((tex) => tex.dispose());
    this.envMaps.clear();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.skidMesh.geometry.dispose();
    (this.skidMesh.material as THREE.Material).dispose();
    this.renderer.dispose();
  }
}

// Re-export unused vector references cleanly
void _vec3A;
void _vec3B;
