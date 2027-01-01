import * as THREE from 'three';
import {
  getTrafficLightState,
  nearestTougeSample,
  sampleGroundHeight,
  TOUGE_HALF_WIDTH,
  TOUGE_SAMPLES,
  type WorldConfig,
} from './worldData';
import type { PoliceCruiser, RivalRacer } from './missions';
import {
  createAwningTexture,
  createBarrierStripeTexture,
  createBeaconColumnTexture,
  createBuildingFacadeTextures,
  createCurbWearTexture,
  createGarageSignTexture,
  createHeadlightPoolTexture,
  createNeonBillboardTexture,
  createRadialGlowTexture,
  createSandTexture,
  createSidewalkTexture,
  createStorefrontTextures,
  createStormDrainTexture,
  createWetAsphaltTextures,
  createWornCrosswalkTexture,
} from './textures';
import type { TrafficCar } from './traffic';
import type { EnvironmentConfig, WaterQuality } from './rules';
import type { PedestrianNpc } from './pedestrians';

export interface CheckpointVisual {
  group: THREE.Group;
  columnMesh: THREE.Mesh;
  columnMat: THREE.MeshBasicMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  chevronMesh: THREE.Mesh;
  chevronMat: THREE.MeshBasicMaterial;
  groundGlowMesh: THREE.Mesh;
  groundGlowMat: THREE.MeshBasicMaterial;
}

export interface QualityLookOptions {
  anisotropyCap: number;
  haloOpacityBoost: number;
  puddlesEnabled: boolean;
  cloudsEnabled: boolean;
  waterQuality: WaterQuality;
  envMapIntensityMul: number;
}

export interface BuiltWorld {
  group: THREE.Group;
  checkpoints: CheckpointVisual[];
  waterMesh: THREE.Mesh;
  updateCheckpoints: (activeIndex: number, elapsed: number) => void;
  updateWater: (elapsed: number) => void;
  updateLivingCity: (elapsed: number, traffic: TrafficCar[]) => void;
  updateRain: (dt: number, centerX: number, centerZ: number, enabled: boolean) => void;
  updatePedestrians: (npcs: PedestrianNpc[], elapsed: number) => void;
  updateMissions: (
    elapsed: number,
    activeMission: 'race' | 'robbery' | 'delivery' | null,
    raceGateIndex: number,
    rareCoupeParked: boolean,
    rareCoupeX: number,
    rareCoupeZ: number,
    rareCoupeHeading: number,
    rivals: RivalRacer[],
    police: PoliceCruiser[]
  ) => void;
  applyEnvironment: (cfg: EnvironmentConfig) => void;
  setQualityLook: (opts: QualityLookOptions) => void;
  dispose: () => void;
}

/**
 * Constructs the ~600m x 600m compact night city island tuned for integrated laptop GPUs:
 * - InstancedMesh buildings, rooftop props, streetlights, and seawall water barriers
 * - Wet asphalt roads with procedural puddle roughnessMap + warm light pool decals (zero heavy PointLights)
 * - Twilight sky dome gradient + distant horizon fog + subtle dark harbor water
 * - Composite multi-part starting Garage Hub with glowing bay lights and illuminated signage
 * - 5 animated glowing checkpoint beacons
 */
export function buildNightCityWorld(
  world: WorldConfig,
  renderer: THREE.WebGLRenderer
): BuiltWorld {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const maxHwAniso = renderer.capabilities.getMaxAnisotropy();
  const maxAniso = Math.min(8, maxHwAniso);
  const anisoTextures: THREE.Texture[] = [];
  const trackAniso = <T extends THREE.Texture>(tex: T): T => {
    disposables.push(tex);
    anisoTextures.push(tex);
    return tex;
  };
  const root = new THREE.Group();

  // =========================================================================
  // 1. MIAMI COASTAL SKY DOME (smooth gradients, sun disc & volumetric clouds)
  // =========================================================================
  const skyGeo = track(new THREE.SphereGeometry(2400, 32, 20));
  const skyMat = track(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uZenith: { value: new THREE.Color(0x1c65bf) },
        uMid: { value: new THREE.Color(0x52a6e8) },
        uHorizon: { value: new THREE.Color(0xd0ebf7) },
        uGlowColor: { value: new THREE.Color(0.95, 0.92, 0.78) },
        uBandColor: { value: new THREE.Color(0.22, 0.32, 0.40) },
        uSunColor: { value: new THREE.Color(1.0, 0.97, 0.88) },
        uSunSize: { value: 0.9978 },
        uGlowDir: { value: new THREE.Vector3(0.48, 0.58, -0.66).normalize() },
        uCloudTop: { value: new THREE.Color(1.0, 0.99, 0.97) },
        uCloudBottom: { value: new THREE.Color(0.76, 0.85, 0.94) },
        uCloudCoverage: { value: 0.48 },
        uCloudOpacity: { value: 0.68 },
        uCloudsEnabled: { value: 1.0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uGlowColor;
        uniform vec3 uBandColor;
        uniform vec3 uSunColor;
        uniform float uSunSize;
        uniform vec3 uGlowDir;
        uniform vec3 uCloudTop;
        uniform vec3 uCloudBottom;
        uniform float uCloudCoverage;
        uniform float uCloudOpacity;
        uniform float uCloudsEnabled;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p = rot * p * 2.05;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
          col = mix(col, uZenith, smoothstep(0.22, 0.78, h));

          // Mie atmospheric glow + crisp sun/moon disc
          float sunDot = max(dot(dir, uGlowDir), 0.0);
          col += uGlowColor * pow(sunDot, 10.0) * 0.62;
          col += uSunColor * pow(sunDot, 180.0) * 0.55;
          float disc = smoothstep(uSunSize - 0.0008, uSunSize + 0.0004, sunDot);
          col = mix(col, uSunColor * 1.45, disc);

          // Warm/cool horizon haze band
          float band = exp(-h * 9.5);
          col += uBandColor * band * 0.35;

          // Stylized volumetric-looking drifting cloud bands
          if (uCloudsEnabled > 0.5 && dir.y > 0.025) {
            vec2 uv = dir.xz / (dir.y + 0.16) * 1.45;
            uv += vec2(uTime * 0.012, uTime * 0.006);
            float n = fbm(uv);
            float nLight = fbm(uv + normalize(uGlowDir.xz + vec2(0.001)) * 0.28);
            float mask = smoothstep(1.0 - uCloudCoverage - 0.16, 1.0 - uCloudCoverage + 0.24, n);
            mask *= smoothstep(0.025, 0.16, dir.y);
            mask *= smoothstep(0.95, 0.35, h * 0.4);
            float lit = clamp((nLight - n) * 2.4 + 0.55, 0.0, 1.0);
            vec3 cloudCol = mix(uCloudBottom, uCloudTop, lit);
            // Warm silver-lining forward scattering near the sun
            cloudCol += uSunColor * pow(sunDot, 6.0) * 0.28;
            col = mix(col, cloudCol, mask * uCloudOpacity);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  root.add(skyDome);

  // =========================================================================
  // 2. ANIMATED RIPPLING TURQUOISE OCEAN / BAY SHADER
  // =========================================================================
  // Lightweight animated ocean plane (gentle vertex swell + fast UV-scrolled ripple normals)
  const waterGeo = track(new THREE.PlaneGeometry(7600, 7600, 12, 12));
  const waterMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uWaveStrength: { value: 1.0 },
        uDetailOctaves: { value: 1.0 },
        uSunDir: { value: new THREE.Vector3(0.48, 0.58, -0.66).normalize() },
        uShallowColor: { value: new THREE.Color(0x28ded6) },
        uDeepColor: { value: new THREE.Color(0x0b528c) },
        uSkyHorizon: { value: new THREE.Color(0xd0ebf7) },
        uSkyZenith: { value: new THREE.Color(0x1c65bf) },
        uSparkleColor: { value: new THREE.Color(0xffffff) },
        uFoamColor: { value: new THREE.Color(0xe6faf8) },
        uFogColor: { value: new THREE.Color(0xc1e1f2) },
        uFogDensity: { value: 0.00072 },
        uFresnelStrength: { value: 0.88 },
        uCityHalf: { value: world.islandHalfSize },
        uBeachMinX: { value: world.beach.minX },
        uBeachMaxX: { value: world.beach.maxX },
        uBeachMaxZ: { value: world.beach.maxZ },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uWaveStrength;
        varying vec3 vWorldPos;
        varying vec2 vUvScrollA;
        varying vec2 vUvScrollB;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float swell = sin(wp.x * 0.012 + uTime * 1.1) * cos(wp.z * 0.015 - uTime * 0.85) * 0.24 * uWaveStrength;
          wp.y += swell;
          vWorldPos = wp.xyz;
          // Fast linear UV scroll computed per-vertex (zero nested trig loops per pixel!)
          vUvScrollA = wp.xz * 0.065 + vec2(uTime * 0.09, -uTime * 0.06);
          vUvScrollB = wp.xz * 0.115 + vec2(-uTime * 0.07, uTime * 0.08);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uWaveStrength;
        uniform float uDetailOctaves;
        uniform vec3 uSunDir;
        uniform vec3 uShallowColor;
        uniform vec3 uDeepColor;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform vec3 uSparkleColor;
        uniform vec3 uFoamColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uFresnelStrength;
        uniform float uCityHalf;
        uniform float uBeachMinX;
        uniform float uBeachMaxX;
        uniform float uBeachMaxZ;
        varying vec3 vWorldPos;
        varying vec2 vUvScrollA;
        varying vec2 vUvScrollB;

        float boxSdf(vec2 p, vec2 b) {
          vec2 d = abs(p) - b;
          return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
        }

        void main() {
          vec2 p = vWorldPos.xz;
          // Lightweight dual UV-scrolled ripple perturbation (Intel UHD friendly!)
          float rx = sin(vUvScrollA.x * 6.2831) + cos(vUvScrollB.y * 6.2831) * 0.55 * uDetailOctaves;
          float rz = cos(vUvScrollA.y * 6.2831) - sin(vUvScrollB.x * 6.2831) * 0.55 * uDetailOctaves;
          vec3 N = normalize(vec3(rx * 0.045 * uWaveStrength, 1.0, rz * 0.045 * uWaveStrength));

          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndotv = max(dot(N, V), 0.0);
          float fresnel = pow(1.0 - ndotv, 3.2) * uFresnelStrength;

          // Distance to main city quay, sandy Miami beach strip, OR west coastal hill peninsula
          float dCity = max(0.0, boxSdf(p, vec2(uCityHalf, uCityHalf)));
          vec2 beachCenter = vec2((uBeachMinX + uBeachMaxX) * 0.5, 0.0);
          vec2 beachHalf = vec2((uBeachMaxX - uBeachMinX) * 0.5, uBeachMaxZ);
          float dBeach = max(0.0, boxSdf(p - beachCenter, beachHalf));
          float dWestHill = max(0.0, boxSdf(p - vec2(-818.0, 0.0), vec2(162.0, 290.0)));
          float shoreDist = min(min(dCity, dBeach), dWestHill);

          // Shallow turquoise band extending ~130m off coastlines and across the bay under the causeway
          float shallowMix = 1.0 - smoothstep(0.0, 145.0, shoreDist);
          float causewayBay = smoothstep(uCityHalf - 20.0, uCityHalf + 60.0, p.x)
                            * (1.0 - smoothstep(uBeachMinX - 20.0, uBeachMinX + 40.0, p.x))
                            * (1.0 - smoothstep(120.0, 260.0, abs(p.y)));
          shallowMix = max(shallowMix, causewayBay * 0.72);
          // Subtle sunlit shimmer in shallows (no heavy nested trig)
          float caustic = 0.5 + 0.5 * rx * rz;
          vec3 waterCol = mix(uDeepColor, uShallowColor, clamp(shallowMix * (0.88 + caustic * 0.16), 0.0, 1.0));

          // Fresnel sky gradient reflection
          vec3 R = reflect(-V, N);
          float reflH = clamp(R.y, 0.0, 1.0);
          vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.55, reflH));
          vec3 col = mix(waterCol, skyRefl, clamp(fresnel * 0.92 + 0.08, 0.0, 0.88));

          // Animated white shoreline foam lapping near quay & sandy beach
          if (shoreDist < 16.0) {
            float foamWave = sin(shoreDist * 0.95 - uTime * 2.0 + rx * 1.1);
            float foam = (1.0 - smoothstep(0.0, 14.0, shoreDist)) * (0.45 + 0.55 * smoothstep(0.15, 0.9, foamWave));
            col = mix(col, uFoamColor, foam * 0.58);
          }

          // Crisp sun / moon specular sparkle glitter across ripples
          vec3 H = normalize(uSunDir + V);
          float ndoth = max(dot(N, H), 0.0);
          float specBroad = pow(ndoth, 38.0) * 0.35;
          float specTight = pow(ndoth, 320.0 + uDetailOctaves * 160.0) * (1.25 + uDetailOctaves * 0.55);
          col += uSparkleColor * (specBroad + specTight);

          // Exponential distance fog matching horizon haze seamlessly
          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = -2.2;
  root.add(waterMesh);

  // Concrete island quay foundation plinth rising above the water
  const quayHalf = world.islandHalfSize;
  const quayGeo = track(new THREE.BoxGeometry(quayHalf * 2, 2.8, quayHalf * 2));
  const quayMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb0a99d,
      roughness: 0.85,
      metalness: 0.05,
    })
  );
  const quay = new THREE.Mesh(quayGeo, quayMat);
  quay.position.y = -1.42; // top face at y = -0.02
  quay.receiveShadow = true;
  root.add(quay);

  // =========================================================================
  // 3. WET ASPHALT BASE + HIGH-GLOSS PUDDLES + ROAD GRID + SIDEWALKS
  // =========================================================================
  const asphaltTex = createWetAsphaltTextures(maxAniso);
  trackAniso(asphaltTex.map);
  trackAniso(asphaltTex.roughnessMap);
  trackAniso(asphaltTex.dryRoughnessMap);
  trackAniso(asphaltTex.bumpMap);

  asphaltTex.map.repeat.set(24, 24);
  asphaltTex.roughnessMap.repeat.set(24, 24);
  asphaltTex.dryRoughnessMap.repeat.set(24, 24);
  asphaltTex.bumpMap.repeat.set(24, 24);

  // Single continuous wet asphalt deck across the island (minimal draw calls & crisp reflections!)
  const roadDeckSize = world.boundaryHalfSize * 2 + 10;
  const roadDeckGeo = track(new THREE.PlaneGeometry(roadDeckSize, roadDeckSize));
  const roadDeckMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: asphaltTex.map,
      roughnessMap: asphaltTex.roughnessMap,
      bumpMap: asphaltTex.bumpMap,
      bumpScale: 0.055,
      roughness: 0.90,
      metalness: 0.16,
      envMapIntensity: 1.55,
    })
  );
  const roadDeck = new THREE.Mesh(roadDeckGeo, roadDeckMat);
  roadDeck.rotation.x = -Math.PI / 2;
  roadDeck.position.y = 0.0;
  roadDeck.receiveShadow = true;
  root.add(roadDeck);

  // Painted center lane dashes & edge lines via InstancedMesh (crisp, zero Z-fighting)
  const dashMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xd9b968,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const edgeLineMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const crosswalkTex = trackAniso(createWornCrosswalkTexture(maxAniso));
  const crosswalkMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: crosswalkTex,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );

  const dashPositions: { x: number; z: number; rotY: number }[] = [];
  const crossPositions: { x: number; z: number; rotY: number }[] = [];

  const maxRoad = world.roadCoords[world.roadCoords.length - 1];
  const minRoad = world.roadCoords[0];

  for (const r of world.roadCoords) {
    for (let s = minRoad + 8; s <= maxRoad - 8; s += 14) {
      let nearInt = false;
      for (const c of world.roadCoords) {
        if (Math.abs(s - c) < 18) {
          nearInt = true;
          break;
        }
      }
      if (nearInt) continue;
      dashPositions.push({ x: r, z: s, rotY: 0 });
      dashPositions.push({ x: s, z: r, rotY: Math.PI / 2 });
    }
  }

  // Crosswalk zebra stripes at each intersection
  for (const rx of world.roadCoords) {
    for (const rz of world.roadCoords) {
      const dist = world.roadWidth * 0.5 + 1.8;
      for (const k of [-8.0, -4.8, -1.6, 1.6, 4.8, 8.0]) {
        if (rz > minRoad) crossPositions.push({ x: rx + k, z: rz - dist, rotY: 0 });
        if (rz < maxRoad) crossPositions.push({ x: rx + k, z: rz + dist, rotY: 0 });
        if (rx > minRoad) crossPositions.push({ x: rx - dist, z: rz + k, rotY: Math.PI / 2 });
        if (rx < maxRoad) crossPositions.push({ x: rx + dist, z: rz + k, rotY: Math.PI / 2 });
      }
    }
  }

  const dummy = new THREE.Object3D();

  const dashGeo = track(new THREE.PlaneGeometry(0.32, 4.2));
  dashGeo.rotateX(-Math.PI / 2);
  const dashInst = new THREE.InstancedMesh(dashGeo, dashMat, dashPositions.length);
  dashPositions.forEach((p, i) => {
    dummy.position.set(p.x, 0.025, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    dashInst.setMatrixAt(i, dummy.matrix);
  });
  dashInst.instanceMatrix.needsUpdate = true;
  dashInst.computeBoundingSphere();
  root.add(dashInst);

  const crossGeo = track(new THREE.PlaneGeometry(0.9, 3.0));
  crossGeo.rotateX(-Math.PI / 2);
  const crossInst = new THREE.InstancedMesh(crossGeo, crosswalkMat, crossPositions.length);
  crossPositions.forEach((p, i) => {
    dummy.position.set(p.x, 0.026, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    crossInst.setMatrixAt(i, dummy.matrix);
  });
  crossInst.instanceMatrix.needsUpdate = true;
  crossInst.computeBoundingSphere();
  root.add(crossInst);

  // Subtle solid road shoulder stripes on each side of every block
  const blockPitch = world.roadCoords[1] - world.roadCoords[0]; // 160m
  const shoulderGeo = track(new THREE.PlaneGeometry(0.24, blockPitch - world.roadWidth - 6));
  shoulderGeo.rotateX(-Math.PI / 2);
  const shoulderMats: { x: number; z: number; rotY: number }[] = [];
  for (const r of world.roadCoords) {
    for (let seg = 0; seg < world.roadCoords.length - 1; seg++) {
      const mid = (world.roadCoords[seg] + world.roadCoords[seg + 1]) * 0.5;
      for (const side of [-1, 1]) {
        const off = world.roadWidth * 0.5 - 0.65;
        shoulderMats.push({ x: r + side * off, z: mid, rotY: 0 });
        shoulderMats.push({ x: mid, z: r + side * off, rotY: Math.PI / 2 });
      }
    }
  }
  const shoulderInst = new THREE.InstancedMesh(shoulderGeo, edgeLineMat, shoulderMats.length);
  shoulderMats.forEach((p, i) => {
    dummy.position.set(p.x, 0.025, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    shoulderInst.setMatrixAt(i, dummy.matrix);
  });
  shoulderInst.instanceMatrix.needsUpdate = true;
  shoulderInst.computeBoundingSphere();
  root.add(shoulderInst);

  // Raised city-block sidewalk slabs (16 blocks via single InstancedMesh)
  const sidewalkTex = trackAniso(createSidewalkTexture(maxAniso));
  const sidewalkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sidewalkTex,
      roughness: 0.78,
      metalness: 0.06,
    })
  );
  const blockSize = blockPitch - world.roadWidth; // 136m (includes 5m sidewalk perimeter on each side)
  const sidewalkGeo = track(new THREE.BoxGeometry(blockSize, 0.24, blockSize));
  const blockCenters: { x: number; z: number }[] = [];
  for (let bx = 0; bx < world.roadCoords.length - 1; bx++) {
    for (let bz = 0; bz < world.roadCoords.length - 1; bz++) {
      blockCenters.push({
        x: (world.roadCoords[bx] + world.roadCoords[bx + 1]) * 0.5,
        z: (world.roadCoords[bz] + world.roadCoords[bz + 1]) * 0.5,
      });
    }
  }
  const sidewalkInst = new THREE.InstancedMesh(sidewalkGeo, sidewalkMat, blockCenters.length);
  sidewalkInst.receiveShadow = true;
  blockCenters.forEach((bc, i) => {
    dummy.position.set(bc.x, 0.10, bc.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sidewalkInst.setMatrixAt(i, dummy.matrix);
  });
  sidewalkInst.instanceMatrix.needsUpdate = true;
  sidewalkInst.computeBoundingSphere();
  root.add(sidewalkInst);

  // Scuffed concrete curb wear rim along all 4 sides of every city block (single InstancedMesh)
  const curbTex = trackAniso(createCurbWearTexture(maxAniso));
  const curbMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: curbTex,
      roughness: 0.8,
      metalness: 0.05,
    })
  );
  const curbGeo = track(new THREE.BoxGeometry(blockSize + 0.4, 0.28, 0.55));
  const curbInst = new THREE.InstancedMesh(curbGeo, curbMat, blockCenters.length * 4);
  let curbIdx = 0;
  const halfB = blockSize * 0.5;
  blockCenters.forEach((bc) => {
    const sides = [
      { x: bc.x, z: bc.z - halfB, rotY: 0 },
      { x: bc.x, z: bc.z + halfB, rotY: 0 },
      { x: bc.x - halfB, z: bc.z, rotY: Math.PI / 2 },
      { x: bc.x + halfB, z: bc.z, rotY: Math.PI / 2 },
    ];
    for (const s of sides) {
      dummy.position.set(s.x, 0.11, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      curbInst.setMatrixAt(curbIdx++, dummy.matrix);
    }
  });
  curbInst.instanceMatrix.needsUpdate = true;
  curbInst.computeBoundingSphere();
  root.add(curbInst);

  // =========================================================================
  // 4. BUILDINGS (Instanced by archetype with procedural lit window maps)
  // =========================================================================
  const archGroups: { [k: number]: typeof world.buildings } = { 0: [], 1: [], 2: [], 3: [] };
  for (const b of world.buildings) archGroups[b.archetype].push(b);

  const roofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1a2130,
      roughness: 0.85,
      metalness: 0.12,
    })
  );

  const hvacMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b4454,
      roughness: 0.72,
      metalness: 0.35,
    })
  );

  const antennaMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.45,
      metalness: 0.75,
    })
  );

  const beaconDotMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
    })
  );

  const unitBoxGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const unitCapGeo = track(new THREE.BoxGeometry(1.03, 1.0, 1.03));
  const hvacGeo = track(new THREE.BoxGeometry(4.2, 1.9, 3.6));
  const tankGeo = track(new THREE.CylinderGeometry(1.6, 1.6, 3.4, 8));
  const antennaGeo = track(new THREE.CylinderGeometry(0.14, 0.35, 11, 6));
  const redDotGeo = track(new THREE.SphereGeometry(0.45, 6, 6));

  // Track rooftop accessory counts + street-level storefronts, awnings & projecting balconies
  const hvacList: { x: number; y: number; z: number; s: number }[] = [];
  const tankList: { x: number; y: number; z: number }[] = [];
  const antList: { x: number; y: number; z: number }[] = [];
  const parapetList: { x: number; y: number; z: number; w: number; d: number }[] = [];
  const setbackList: { x: number; y: number; z: number; w: number; d: number; h: number }[] = [];
  const awningList: { x: number; y: number; z: number; w: number; rotY: number; style: 0 | 1 }[] = [];
  const storefrontGlassList: { x: number; y: number; z: number; w: number; d: number }[] = [];
  const balconyList: { x: number; y: number; z: number; w: number; d: number; rotY: number }[] = [];
  const wallMaterials: { mat: THREE.MeshStandardMaterial; baseEmissive: number; baseEnv: number }[] = [];

  const storefrontTex = createStorefrontTextures(maxAniso);
  trackAniso(storefrontTex.map);
  trackAniso(storefrontTex.emissiveMap);

  const storefrontMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: storefrontTex.map,
      emissive: 0xffffff,
      emissiveMap: storefrontTex.emissiveMap,
      emissiveIntensity: 0.72,
      roughness: 0.24,
      metalness: 0.35,
    })
  );
  const balconyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2a313e,
      roughness: 0.78,
      metalness: 0.25,
    })
  );
  const awningTex0 = trackAniso(createAwningTexture('#7f1d1d', '#f5ebe0', maxAniso));
  const awningTex1 = trackAniso(createAwningTexture('#14532d', '#e2e8f0', maxAniso));
  const awningMat0 = track(
    new THREE.MeshStandardMaterial({ map: awningTex0, roughness: 0.72, metalness: 0.05 })
  );
  const awningMat1 = track(
    new THREE.MeshStandardMaterial({ map: awningTex1, roughness: 0.72, metalness: 0.05 })
  );

  for (let arch = 0 as 0 | 1 | 2 | 3; arch <= 3; arch = (arch + 1) as 0 | 1 | 2 | 3) {
    const list = archGroups[arch];
    if (list.length === 0) continue;

    const facade = createBuildingFacadeTextures(arch, maxAniso);
    track(facade.map);
    track(facade.emissiveMap);

    const baseEmissive = arch === 2 ? 0.85 : 0.72;
    const isGlassTower = arch === 2;
    const wallMat = track(
      isGlassTower
        ? new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: facade.map,
            emissive: 0xffffff,
            emissiveMap: facade.emissiveMap,
            emissiveIntensity: baseEmissive,
            roughness: 0.16,
            metalness: 0.78,
            envMapIntensity: 1.55,
          })
        : new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: facade.map,
            emissive: 0xffffff,
            emissiveMap: facade.emissiveMap,
            emissiveIntensity: baseEmissive,
            roughness: 0.65,
            metalness: 0.14,
            envMapIntensity: 0.8,
          })
    );
    wallMaterials.push({ mat: wallMat, baseEmissive, baseEnv: isGlassTower ? 1.55 : 0.8 });

    // 6-material array so the top roof face never displays lit windows
    const mats = [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat];
    const inst = new THREE.InstancedMesh(unitBoxGeo, mats, list.length);
    inst.castShadow = true;
    inst.receiveShadow = true;

    const colorTmp = new THREE.Color();
    const whiteRef = new THREE.Color(0xffffff);
    list.forEach((b, i) => {
      dummy.position.set(b.x, 0.22 + b.height * 0.5, b.z);
      dummy.rotation.set(0, b.rotationY, 0);
      dummy.scale.set(b.width, b.height, b.depth);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);

      // Subtle coastal Miami tint variation across instances (zero per-item allocation)
      colorTmp.setHex(b.tintHex).lerp(whiteRef, isGlassTower ? 0.55 : 0.48);
      inst.setColorAt(i, colorTmp);

      const roofY = 0.22 + b.height;
      parapetList.push({ x: b.x, y: roofY + 0.5, z: b.z, w: b.width, d: b.depth });

      // Ground-floor glass storefront podium ring + sloped warm awnings on city blocks
      if (b.archetype !== 3) {
        storefrontGlassList.push({
          x: b.x,
          y: 2.35,
          z: b.z,
          w: b.width + 0.42,
          d: b.depth + 0.42,
        });
        const aStyle = (b.id % 2) as 0 | 1;
        // Front & back awnings
        awningList.push({
          x: b.x,
          y: 4.5,
          z: b.z + b.depth * 0.5 + 1.05,
          w: b.width * 0.76,
          rotY: 0,
          style: aStyle,
        });
        awningList.push({
          x: b.x,
          y: 4.5,
          z: b.z - b.depth * 0.5 - 1.05,
          w: b.width * 0.76,
          rotY: Math.PI,
          style: aStyle,
        });
      }

      // Projecting balcony ledges on brick & concrete mid-rises (all 4 street-facing sides)
      if ((b.archetype === 0 || b.archetype === 1) && b.height >= 22) {
        const floorCount = Math.min(4, Math.floor((b.height - 8) / 8));
        for (let f = 0; f < floorCount; f++) {
          const by = 9.5 + f * 7.8;
          if (by > roofY - 3) break;
          const bw = Math.min(8.5, b.width * 0.34);
          const bd = Math.min(8.5, b.depth * 0.34);
          const xOff = (f % 2 === 0 ? -1 : 1) * (b.width * 0.2);
          const zOff = (f % 2 === 0 ? 1 : -1) * (b.depth * 0.2);
          balconyList.push({
            x: b.x + xOff,
            y: by,
            z: b.z + b.depth * 0.5 + 0.65,
            w: bw,
            d: 1.35,
            rotY: 0,
          });
          balconyList.push({
            x: b.x - xOff,
            y: by,
            z: b.z - b.depth * 0.5 - 0.65,
            w: bw,
            d: 1.35,
            rotY: Math.PI,
          });
          balconyList.push({
            x: b.x + b.width * 0.5 + 0.65,
            y: by,
            z: b.z + zOff,
            w: bd,
            d: 1.35,
            rotY: Math.PI * 0.5,
          });
          balconyList.push({
            x: b.x - b.width * 0.5 - 0.65,
            y: by,
            z: b.z - zOff,
            w: bd,
            d: 1.35,
            rotY: -Math.PI * 0.5,
          });
        }
      }

      if (b.archetype === 2) {
        // Stepped upper penthouse tier for silhouette depth
        const sh = 7 + (b.id % 4) * 2;
        setbackList.push({ x: b.x, y: roofY + sh * 0.5, z: b.z, w: b.width * 0.62, d: b.depth * 0.62, h: sh });
        if (b.hasRoofAntenna) antList.push({ x: b.x, y: roofY + sh + 5.5, z: b.z });
      } else {
        if (b.hasHvac) hvacList.push({ x: b.x - b.width * 0.18, y: roofY + 0.95, z: b.z + b.depth * 0.12, s: 0.9 + (b.id % 3) * 0.15 });
        if (b.hasWaterTank) tankList.push({ x: b.x + b.width * 0.22, y: roofY + 1.7, z: b.z - b.depth * 0.18 });
        if (b.hasRoofAntenna) antList.push({ x: b.x + b.width * 0.1, y: roofY + 5.5, z: b.z });
      }
    });

    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    root.add(inst);
  }

  // Batched ground-floor storefronts
  if (storefrontGlassList.length > 0) {
    const sfInst = new THREE.InstancedMesh(unitBoxGeo, storefrontMat, storefrontGlassList.length);
    storefrontGlassList.forEach((sf, i) => {
      dummy.position.set(sf.x, sf.y, sf.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sf.w, 4.1, sf.d);
      dummy.updateMatrix();
      sfInst.setMatrixAt(i, dummy.matrix);
    });
    sfInst.instanceMatrix.needsUpdate = true;
    sfInst.computeBoundingSphere();
    root.add(sfInst);
  }

  // Batched sloped striped fabric awnings (2 color styles)
  const awningGeo = track(new THREE.BoxGeometry(1, 0.24, 2.2));
  for (const style of [0, 1] as const) {
    const items = awningList.filter((a) => a.style === style);
    if (items.length === 0) continue;
    const aInst = new THREE.InstancedMesh(awningGeo, style === 0 ? awningMat0 : awningMat1, items.length);
    items.forEach((a, i) => {
      dummy.position.set(a.x, a.y, a.z);
      dummy.rotation.set(0.28, a.rotY, 0);
      dummy.scale.set(a.w, 1, 1);
      dummy.updateMatrix();
      aInst.setMatrixAt(i, dummy.matrix);
    });
    aInst.instanceMatrix.needsUpdate = true;
    aInst.computeBoundingSphere();
    root.add(aInst);
  }

  // Batched projecting residential balconies
  if (balconyList.length > 0) {
    const bGeo = track(new THREE.BoxGeometry(1, 0.72, 1));
    const balcInst = new THREE.InstancedMesh(bGeo, balconyMat, balconyList.length);
    balconyList.forEach((bl, i) => {
      dummy.position.set(bl.x, bl.y, bl.z);
      dummy.rotation.set(0, bl.rotY, 0);
      dummy.scale.set(bl.w, 1, bl.d);
      dummy.updateMatrix();
      balcInst.setMatrixAt(i, dummy.matrix);
    });
    balcInst.instanceMatrix.needsUpdate = true;
    balcInst.computeBoundingSphere();
    root.add(balcInst);
  }

  // Rooftop parapets, stepped tower tiers, HVAC units, water tanks, antennas & aviation lights
  if (parapetList.length > 0) {
    const pInst = new THREE.InstancedMesh(unitCapGeo, roofMat, parapetList.length);
    parapetList.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(p.w, 1.0, p.d);
      dummy.updateMatrix();
      pInst.setMatrixAt(i, dummy.matrix);
    });
    pInst.instanceMatrix.needsUpdate = true;
    pInst.computeBoundingSphere();
    root.add(pInst);
  }

  if (setbackList.length > 0) {
    const sInst = new THREE.InstancedMesh(unitBoxGeo, roofMat, setbackList.length);
    const crownBandMat = track(
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 })
    );
    const cBandInst = new THREE.InstancedMesh(unitBoxGeo, crownBandMat, setbackList.length);
    const cCol = new THREE.Color();
    const crownPalette = [0x38bdf8, 0xfbbf24, 0xf472b6, 0xf8fafc, 0x22d3ee];
    setbackList.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s.w, s.h, s.d);
      dummy.updateMatrix();
      sInst.setMatrixAt(i, dummy.matrix);

      // Glowing architectural rooftop crown strip around every supertall tower (GTA V skyline pop!)
      dummy.position.set(s.x, s.y + s.h * 0.5 + 0.45, s.z);
      dummy.scale.set(s.w + 0.6, 0.85, s.d + 0.6);
      dummy.updateMatrix();
      cBandInst.setMatrixAt(i, dummy.matrix);
      cBandInst.setColorAt(i, cCol.setHex(crownPalette[i % crownPalette.length]));
    });
    sInst.instanceMatrix.needsUpdate = true;
    cBandInst.instanceMatrix.needsUpdate = true;
    if (cBandInst.instanceColor) cBandInst.instanceColor.needsUpdate = true;
    sInst.computeBoundingSphere();
    cBandInst.computeBoundingSphere();
    root.add(sInst, cBandInst);
  }

  if (hvacList.length > 0) {
    const hInst = new THREE.InstancedMesh(hvacGeo, hvacMat, hvacList.length);
    hvacList.forEach((h, i) => {
      dummy.position.set(h.x, h.y, h.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(h.s, 1, h.s);
      dummy.updateMatrix();
      hInst.setMatrixAt(i, dummy.matrix);
    });
    hInst.instanceMatrix.needsUpdate = true;
    hInst.computeBoundingSphere();
    root.add(hInst);
  }

  if (tankList.length > 0) {
    const tInst = new THREE.InstancedMesh(tankGeo, hvacMat, tankList.length);
    tankList.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tInst.setMatrixAt(i, dummy.matrix);
    });
    tInst.instanceMatrix.needsUpdate = true;
    tInst.computeBoundingSphere();
    root.add(tInst);
  }

  if (antList.length > 0) {
    const aInst = new THREE.InstancedMesh(antennaGeo, antennaMat, antList.length);
    const bInst = new THREE.InstancedMesh(redDotGeo, beaconDotMat, antList.length);
    antList.forEach((a, i) => {
      dummy.position.set(a.x, a.y, a.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      aInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(a.x, a.y + 5.6, a.z);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
    });
    aInst.instanceMatrix.needsUpdate = true;
    bInst.instanceMatrix.needsUpdate = true;
    aInst.computeBoundingSphere();
    bInst.computeBoundingSphere();
    root.add(aInst);
    root.add(bInst);
  }

  // =========================================================================
  // 5. WARM STREETLIGHTS + FAKE GROUND LIGHT POOLS (ultra-fast on Intel UHD)
  // =========================================================================
  const poleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.72,
      roughness: 0.38,
    })
  );
  const lampBulbMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffd27a,
    })
  );
  const glowPoolTex = track(createRadialGlowTexture('rgba(255, 188, 72, 0.38)', 'rgba(255, 160, 40, 0.0)'));
  const glowPoolMat = track(
    new THREE.MeshBasicMaterial({
      map: glowPoolTex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );

  const count = world.streetlights.length;
  const poleGeo = track(new THREE.CylinderGeometry(0.11, 0.16, 8.6, 6));
  const armGeo = track(new THREE.BoxGeometry(2.6, 0.14, 0.14));
  const bulbGeo = track(new THREE.BoxGeometry(0.95, 0.16, 0.38));
  const poolGeo = track(new THREE.PlaneGeometry(18, 18));
  poolGeo.rotateX(-Math.PI / 2);

  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, count);
  const armInst = new THREE.InstancedMesh(armGeo, poleMat, count);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, lampBulbMat, count);
  const poolInst = new THREE.InstancedMesh(poolGeo, glowPoolMat, count);

  world.streetlights.forEach((sl, i) => {
    const dirX = Math.cos(sl.rotationY);
    const dirZ = -Math.sin(sl.rotationY);

    dummy.position.set(sl.x, 4.3, sl.z);
    dummy.rotation.set(0, sl.rotationY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sl.x + dirX * 1.2, 8.5, sl.z + dirZ * 1.2);
    dummy.updateMatrix();
    armInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sl.x + dirX * 2.2, 8.38, sl.z + dirZ * 2.2);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sl.x + dirX * 3.4, 0.04, sl.z + dirZ * 3.4);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  });

  poleInst.instanceMatrix.needsUpdate = true;
  armInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;
  poleInst.computeBoundingSphere();
  armInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  poolInst.computeBoundingSphere();
  root.add(poleInst, armInst, bulbInst, poolInst);

  // =========================================================================
  // 6. SEAWALL WATER BARRIERS AROUND ISLAND PERIMETER (Open gap for east causeway!)
  // =========================================================================
  const barrierTex = track(createBarrierStripeTexture(maxAniso));
  const barrierMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: barrierTex,
      roughness: 0.72,
      metalness: 0.12,
    })
  );
  const segLen = 10;
  const bHalf = world.boundaryHalfSize + 0.8;
  const cw = world.causeway;
  const wh = world.westHill;
  const barrierCoords: { x: number; z: number; rotY: number }[] = [];
  for (let p = -bHalf + 5; p <= bHalf - 5; p += segLen) {
    barrierCoords.push({ x: p, z: -bHalf, rotY: 0 });
    barrierCoords.push({ x: p, z: bHalf, rotY: 0 });
    // Leave open entrance along west seawall where the coastal hill touge road begins
    if (Math.abs(p - wh.gapZ) > wh.gapHalfWidth + 2.5) {
      barrierCoords.push({ x: -bHalf, z: p, rotY: Math.PI / 2 });
    }
    // Leave open entrance along east seawall where the coastal causeway bridge begins
    if (Math.abs(p - cw.centerZ) > cw.halfWidth + 2.5) {
      barrierCoords.push({ x: bHalf, z: p, rotY: Math.PI / 2 });
    }
  }
  const barrierGeo = track(new THREE.BoxGeometry(segLen - 0.35, 1.45, 0.95));
  const barrierInst = new THREE.InstancedMesh(barrierGeo, barrierMat, barrierCoords.length);
  barrierCoords.forEach((b, i) => {
    dummy.position.set(b.x, 0.72, b.z);
    dummy.rotation.set(0, b.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    barrierInst.setMatrixAt(i, dummy.matrix);
  });
  barrierInst.instanceMatrix.needsUpdate = true;
  barrierInst.computeBoundingSphere();
  root.add(barrierInst);

  // Corner warning bollard beacons around water edge (every 80m)
  const bollardGeo = track(new THREE.BoxGeometry(0.45, 0.95, 0.45));
  const bollardMat = track(new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  const bollardPts: { x: number; z: number }[] = [];
  for (let p = minRoad; p <= maxRoad; p += 80) {
    bollardPts.push({ x: p, z: -bHalf });
    bollardPts.push({ x: p, z: bHalf });
    if (Math.abs(p - wh.gapZ) > wh.gapHalfWidth + 4) {
      bollardPts.push({ x: -bHalf, z: p });
    }
    if (Math.abs(p - cw.centerZ) > cw.halfWidth + 4) {
      bollardPts.push({ x: bHalf, z: p });
    }
  }
  const bollardInst = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardPts.length);
  bollardPts.forEach((pt, i) => {
    dummy.position.set(pt.x, 1.9, pt.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bollardInst.setMatrixAt(i, dummy.matrix);
  });
  bollardInst.instanceMatrix.needsUpdate = true;
  bollardInst.computeBoundingSphere();
  root.add(bollardInst);

  // =========================================================================
  // 6B. COASTAL CAUSEWAY BRIDGE + CONCRETE PILLARS + GUARDRAILS + BEACH STRIP
  // =========================================================================
  const cwLen = cw.endX - cw.startX;
  const cwMidX = (cw.startX + cw.endX) * 0.5;
  const bridgeConcreteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd6d2c9,
      roughness: 0.78,
      metalness: 0.06,
    })
  );
  const railMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6ebf0,
      roughness: 0.34,
      metalness: 0.65,
      envMapIntensity: 1.2,
    })
  );

  // Causeway asphalt deck with properly scaled world-space UV tiling (zero stretching)
  const cwAsphaltTex = createWetAsphaltTextures(maxAniso);
  trackAniso(cwAsphaltTex.map);
  trackAniso(cwAsphaltTex.roughnessMap);
  trackAniso(cwAsphaltTex.dryRoughnessMap);
  trackAniso(cwAsphaltTex.bumpMap);
  for (const t of [cwAsphaltTex.map, cwAsphaltTex.roughnessMap, cwAsphaltTex.dryRoughnessMap, cwAsphaltTex.bumpMap]) {
    t.repeat.set(11, 1);
    t.needsUpdate = true;
  }
  const cwDeckGeo = track(new THREE.BoxGeometry(cwLen + 10, 1.2, cw.halfWidth * 2));
  const cwDeckMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: cwAsphaltTex.map,
      roughnessMap: cwAsphaltTex.roughnessMap,
      bumpMap: cwAsphaltTex.bumpMap,
      bumpScale: 0.035,
      roughness: 0.9,
      metalness: 0.14,
      envMapIntensity: 1.25,
    })
  );
  const cwDeck = new THREE.Mesh(cwDeckGeo, cwDeckMat);
  cwDeck.position.set(cwMidX, -0.6, cw.centerZ);
  cwDeck.receiveShadow = true;
  cwDeck.castShadow = true;
  root.add(cwDeck);

  // Causeway center lane dashes & edge lines
  const cwDashCount = Math.floor(cwLen / 14);
  const cwDashInst = new THREE.InstancedMesh(dashGeo, dashMat, cwDashCount);
  for (let i = 0; i < cwDashCount; i++) {
    dummy.position.set(cw.startX + 10 + i * 14, 0.025, cw.centerZ);
    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cwDashInst.setMatrixAt(i, dummy.matrix);
  }
  cwDashInst.instanceMatrix.needsUpdate = true;
  cwDashInst.computeBoundingSphere();
  root.add(cwDashInst);

  // Twin solid edge stripes along bridge
  const cwEdgeGeo = track(new THREE.PlaneGeometry(cwLen + 4, 0.28));
  cwEdgeGeo.rotateX(-Math.PI / 2);
  for (const side of [-1, 1]) {
    const edge = new THREE.Mesh(cwEdgeGeo, edgeLineMat);
    edge.position.set(cwMidX, 0.024, cw.centerZ + side * (cw.halfWidth - 1.5));
    root.add(edge);
  }

  // Concrete side parapet curbs & galvanized guardrails (north & south)
  const cwCurbGeo = track(new THREE.BoxGeometry(cwLen + 8, 0.85, 0.9));
  const cwRailTopGeo = track(new THREE.BoxGeometry(cwLen + 8, 0.24, 0.28));
  for (const side of [-1, 1]) {
    const rz = cw.centerZ + side * (cw.halfWidth - 0.45);
    const curb = new THREE.Mesh(cwCurbGeo, bridgeConcreteMat);
    curb.position.set(cwMidX, 0.42, rz);
    curb.castShadow = true;
    curb.receiveShadow = true;
    root.add(curb);

    const rail = new THREE.Mesh(cwRailTopGeo, railMetalMat);
    rail.position.set(cwMidX, 1.32, rz);
    rail.castShadow = true;
    root.add(rail);
  }

  // Guardrail posts & concrete support piers plunging deep into the turquoise bay (InstancedMesh)
  const postCount = Math.floor(cwLen / 8) * 2;
  const cwPostGeo = track(new THREE.BoxGeometry(0.18, 0.65, 0.18));
  const cwPostInst = new THREE.InstancedMesh(cwPostGeo, railMetalMat, postCount);
  let pIdx = 0;
  for (let px = cw.startX + 4; px < cw.endX - 4 && pIdx + 1 < postCount; px += 8) {
    for (const side of [-1, 1]) {
      dummy.position.set(px, 1.05, cw.centerZ + side * (cw.halfWidth - 0.45));
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cwPostInst.setMatrixAt(pIdx++, dummy.matrix);
    }
  }
  cwPostInst.instanceMatrix.needsUpdate = true;
  cwPostInst.computeBoundingSphere();
  root.add(cwPostInst);

  // Heavy concrete support pillars + crossbeams beneath bridge deck
  const pierXs: number[] = [];
  for (let x = cw.startX + 36; x <= cw.endX - 24; x += cw.pillarSpacing) {
    pierXs.push(x);
  }
  const pierColGeo = track(new THREE.CylinderGeometry(1.45, 1.75, 10, 10));
  const pierCapGeo = track(new THREE.BoxGeometry(3.4, 1.8, cw.halfWidth * 2 + 1.2));
  const pierColInst = new THREE.InstancedMesh(pierColGeo, bridgeConcreteMat, pierXs.length * 2);
  const pierCapInst = new THREE.InstancedMesh(pierCapGeo, bridgeConcreteMat, pierXs.length);
  pierXs.forEach((px, i) => {
    dummy.position.set(px, -1.5, cw.centerZ);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pierCapInst.setMatrixAt(i, dummy.matrix);

    for (let s = 0; s < 2; s++) {
      dummy.position.set(px, -5.8, cw.centerZ + (s === 0 ? -7.2 : 7.2));
      dummy.updateMatrix();
      pierColInst.setMatrixAt(i * 2 + s, dummy.matrix);
    }
  });
  pierCapInst.instanceMatrix.needsUpdate = true;
  pierColInst.instanceMatrix.needsUpdate = true;
  pierCapInst.computeBoundingSphere();
  pierColInst.computeBoundingSphere();
  root.add(pierCapInst, pierColInst);

  // Sandy Miami Beach Strip (sloping gracefully into turquoise water)
  const beach = world.beach;
  const beachW = beach.maxX - beach.minX;
  const beachL = beach.maxZ - beach.minZ;
  const sandTex = createSandTexture(maxAniso);
  trackAniso(sandTex.map);
  trackAniso(sandTex.bumpMap);

  const sandMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sandTex.map,
      bumpMap: sandTex.bumpMap,
      bumpScale: 0.08,
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  const sandGeo = track(new THREE.BoxGeometry(beachW, 2.8, beachL, 12, 1, 1));
  // Slope eastern shoreline gently down into the shallow turquoise Atlantic water
  const sPos = sandGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const vx = sPos.getX(i);
    const vy = sPos.getY(i);
    if (vy > 0) {
      const eastNorm = (vx + beachW * 0.5) / beachW; // 0 = west bayfront, 1 = east shoreline
      const drop = eastNorm > 0.55 ? ((eastNorm - 0.55) / 0.45) * 1.45 : 0;
      const dune = eastNorm < 0.25 ? Math.sin(eastNorm * Math.PI * 2) * 0.25 : 0;
      sPos.setY(i, vy + dune - drop);
    }
  }
  sandGeo.computeVertexNormals();
  const sandMesh = new THREE.Mesh(sandGeo, sandMat);
  sandMesh.position.set((beach.minX + beach.maxX) * 0.5, -1.42, (beach.minZ + beach.maxZ) * 0.5);
  sandMesh.receiveShadow = true;
  root.add(sandMesh);

  // Paved coastal turnaround apron with its own crisp world-space tiling
  const apronAsphaltTex = createWetAsphaltTextures(maxAniso);
  trackAniso(apronAsphaltTex.map);
  trackAniso(apronAsphaltTex.roughnessMap);
  trackAniso(apronAsphaltTex.dryRoughnessMap);
  trackAniso(apronAsphaltTex.bumpMap);
  for (const t of [apronAsphaltTex.map, apronAsphaltTex.roughnessMap, apronAsphaltTex.dryRoughnessMap, apronAsphaltTex.bumpMap]) {
    t.repeat.set(2, 1.5);
    t.needsUpdate = true;
  }
  const apronMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: apronAsphaltTex.map,
      roughnessMap: apronAsphaltTex.roughnessMap,
      bumpMap: apronAsphaltTex.bumpMap,
      bumpScale: 0.035,
      roughness: 0.9,
      metalness: 0.14,
      envMapIntensity: 1.25,
    })
  );
  const apronGeo = track(new THREE.BoxGeometry(48, 0.22, 36));
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.position.set(beach.minX + 24, -0.05, cw.centerZ);
  apronMesh.receiveShadow = true;
  root.add(apronMesh);

  // Iconic Miami Pastel Lifeguard Tower on stilts overlooking the shoreline
  const lgGroup = new THREE.Group();
  lgGroup.position.set(beach.lifeguardX, -0.3, beach.lifeguardZ);
  const lgWoodMat = track(new THREE.MeshStandardMaterial({ color: 0xf5f0e6, roughness: 0.8 }));
  const lgTealMat = track(new THREE.MeshStandardMaterial({ color: 0x1ec8c8, roughness: 0.45 }));
  const lgCoralMat = track(new THREE.MeshStandardMaterial({ color: 0xff7b89, roughness: 0.48 }));

  const lgStiltGeo = track(new THREE.BoxGeometry(0.35, 3.6, 0.35));
  for (const sx of [-1.8, 1.8]) {
    for (const sz of [-1.8, 1.8]) {
      const stilt = new THREE.Mesh(lgStiltGeo, lgWoodMat);
      stilt.position.set(sx, 1.8, sz);
      stilt.castShadow = true;
      lgGroup.add(stilt);
    }
  }
  const lgDeck = new THREE.Mesh(track(new THREE.BoxGeometry(5.4, 0.28, 5.4)), lgWoodMat);
  lgDeck.position.set(0, 3.5, 0);
  lgDeck.castShadow = true;
  lgGroup.add(lgDeck);
  const lgCabin = new THREE.Mesh(track(new THREE.BoxGeometry(3.4, 2.5, 3.4)), lgTealMat);
  lgCabin.position.set(0, 4.9, 0);
  lgCabin.castShadow = true;
  lgGroup.add(lgCabin);
  const lgStripe = new THREE.Mesh(track(new THREE.BoxGeometry(3.52, 0.6, 3.52)), lgCoralMat);
  lgStripe.position.set(0, 4.2, 0);
  lgGroup.add(lgStripe);
  const lgRoof = new THREE.Mesh(track(new THREE.ConeGeometry(3.4, 1.4, 4)), lgWoodMat);
  lgRoof.position.set(0, 6.8, 0);
  lgRoof.rotation.y = Math.PI * 0.25;
  lgRoof.castShadow = true;
  lgGroup.add(lgRoof);
  root.add(lgGroup);

  // White Beach Umbrellas & Loungers along the coast (InstancedMesh)
  const umbrellas = world.beachProps.filter((bp) => bp.kind === 'umbrella');
  const loungers = world.beachProps.filter((bp) => bp.kind === 'lounger');

  if (umbrellas.length > 0) {
    const uPoleGeo = track(new THREE.CylinderGeometry(0.06, 0.07, 2.8, 6));
    const uCanopyGeo = track(new THREE.ConeGeometry(2.35, 0.78, 8));
    const uPoleMat = track(new THREE.MeshLambertMaterial({ color: 0xe6ddd0 }));
    const uCanopyMat = track(new THREE.MeshLambertMaterial({ color: 0xffffff }));

    const uPoleInst = new THREE.InstancedMesh(uPoleGeo, uPoleMat, umbrellas.length);
    const uCanopyInst = new THREE.InstancedMesh(uCanopyGeo, uCanopyMat, umbrellas.length);
    uCanopyInst.castShadow = true;
    const uCol = new THREE.Color();
    const uPal = [0xffffff, 0xe8f9fb, 0xfff0ee];

    umbrellas.forEach((u, i) => {
      dummy.position.set(u.x, u.groundY + 1.35, u.z);
      dummy.rotation.set(0.06, u.rotationY, 0.05);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      uPoleInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(u.x + 0.05, u.groundY + 2.68, u.z + 0.06);
      dummy.updateMatrix();
      uCanopyInst.setMatrixAt(i, dummy.matrix);
      uCanopyInst.setColorAt(i, uCol.setHex(uPal[u.stripeStyle]));
    });
    uPoleInst.instanceMatrix.needsUpdate = true;
    uCanopyInst.instanceMatrix.needsUpdate = true;
    if (uCanopyInst.instanceColor) uCanopyInst.instanceColor.needsUpdate = true;
    uPoleInst.computeBoundingSphere();
    uCanopyInst.computeBoundingSphere();
    root.add(uPoleInst, uCanopyInst);
  }

  if (loungers.length > 0) {
    const lBaseGeo = track(new THREE.BoxGeometry(0.86, 0.22, 2.05));
    const lBackGeo = track(new THREE.BoxGeometry(0.84, 0.16, 0.78));
    const lMat = track(new THREE.MeshLambertMaterial({ color: 0xf8fafc }));
    const lBaseInst = new THREE.InstancedMesh(lBaseGeo, lMat, loungers.length);
    const lBackInst = new THREE.InstancedMesh(lBackGeo, lMat, loungers.length);
    lBaseInst.castShadow = true;

    loungers.forEach((l, i) => {
      dummy.position.set(l.x, l.groundY + 0.22, l.z);
      dummy.rotation.set(0, l.rotationY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lBaseInst.setMatrixAt(i, dummy.matrix);

      const sinR = Math.sin(l.rotationY);
      const cosR = Math.cos(l.rotationY);
      dummy.position.set(l.x - sinR * 0.7, l.groundY + 0.56, l.z - cosR * 0.7);
      dummy.rotation.set(0.55, l.rotationY, 0);
      dummy.updateMatrix();
      lBackInst.setMatrixAt(i, dummy.matrix);
    });
    lBaseInst.instanceMatrix.needsUpdate = true;
    lBackInst.instanceMatrix.needsUpdate = true;
    lBaseInst.computeBoundingSphere();
    lBackInst.computeBoundingSphere();
    root.add(lBaseInst, lBackInst);
  }

  // Storm drain grates stamped along curb gutters (InstancedMesh)
  if (world.stormDrains.length > 0) {
    const drainTex = trackAniso(createStormDrainTexture(maxAniso));
    const drainGeo = track(new THREE.PlaneGeometry(0.95, 1.85));
    drainGeo.rotateX(-Math.PI / 2);
    const drainMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: drainTex,
        roughness: 0.52,
        metalness: 0.58,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    const drainInst = new THREE.InstancedMesh(drainGeo, drainMat, world.stormDrains.length);
    world.stormDrains.forEach((dr, i) => {
      dummy.position.set(dr.x, 0.028, dr.z);
      dummy.rotation.set(0, dr.rotationY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      drainInst.setMatrixAt(i, dummy.matrix);
    });
    drainInst.instanceMatrix.needsUpdate = true;
    drainInst.computeBoundingSphere();
    root.add(drainInst);
  }

  // Distant reflective Miami barrier-island skyline silhouettes (lightweight MeshStandardMaterial)
  let distantTowerMat: THREE.MeshStandardMaterial | null = null;
  if (world.distantTowers.length > 0) {
    const dtMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.22,
        metalness: 0.7,
        envMapIntensity: 1.35,
      })
    );
    distantTowerMat = dtMat;
    const dtInst = new THREE.InstancedMesh(unitBoxGeo, dtMat, world.distantTowers.length);
    const dtCol = new THREE.Color();
    world.distantTowers.forEach((t, i) => {
      dummy.position.set(t.x, t.height * 0.5 - 2.0, t.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(t.width, t.height, t.depth);
      dummy.updateMatrix();
      dtInst.setMatrixAt(i, dummy.matrix);
      dtInst.setColorAt(i, dtCol.setHex(t.tintHex));
    });
    dtInst.instanceMatrix.needsUpdate = true;
    if (dtInst.instanceColor) dtInst.instanceColor.needsUpdate = true;
    dtInst.computeBoundingSphere();
    root.add(dtInst);
  }

  // =========================================================================
  // 7. STARTING GARAGE HUB (Composite architectural service bay on Central Ave)
  // =========================================================================
  const hubGroup = new THREE.Group();
  hubGroup.position.set(world.garageCenter.x, 0, world.garageCenter.z);

  const hubSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x222938,
      metalness: 0.62,
      roughness: 0.36,
    })
  );
  const hubConcreteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b4252,
      roughness: 0.82,
      metalness: 0.08,
    })
  );
  const hubAmberStripMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffc864,
    })
  );
  const hubSignTex = track(createGarageSignTexture(maxAniso));
  const hubSignMat = track(
    new THREE.MeshBasicMaterial({
      map: hubSignTex,
    })
  );

  // Overhead canopy deck
  const canopyGeo = track(new THREE.BoxGeometry(27.5, 1.25, 29));
  const canopy = new THREE.Mesh(canopyGeo, hubSteelMat);
  canopy.position.set(0, 8.6, 0);
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  hubGroup.add(canopy);

  // Illuminated amber roof rim strips
  const rimGeo = track(new THREE.BoxGeometry(27.8, 0.28, 0.35));
  for (const sz of [-14.55, 14.55]) {
    const rim = new THREE.Mesh(rimGeo, hubAmberStripMat);
    rim.position.set(0, 8.05, sz);
    hubGroup.add(rim);
  }

  // Front & rear illuminated "HUB 04 · GARAGE" fascia signs
  const signGeo = track(new THREE.PlaneGeometry(16, 3.0));
  const frontSign = new THREE.Mesh(signGeo, hubSignMat);
  frontSign.position.set(0, 10.6, -14.2);
  frontSign.rotation.y = Math.PI; // visible when looking back toward hub from avenue
  hubGroup.add(frontSign);

  const rearSign = new THREE.Mesh(signGeo, hubSignMat);
  rearSign.position.set(0, 10.6, 14.2);
  hubGroup.add(rearSign);

  // Sign mounting steel frame
  const signBackGeo = track(new THREE.BoxGeometry(16.6, 3.3, 0.55));
  for (const sz of [-13.9, 13.9]) {
    const sb = new THREE.Mesh(signBackGeo, hubSteelMat);
    sb.position.set(0, 10.6, sz);
    hubGroup.add(sb);
  }

  // Structural side columns & concrete service plinths
  const colGeo = track(new THREE.BoxGeometry(1.8, 8.2, 1.8));
  const sideWallGeo = track(new THREE.BoxGeometry(2.1, 4.6, 26));
  for (const sx of [-12.2, 12.2]) {
    const sideWall = new THREE.Mesh(sideWallGeo, hubConcreteMat);
    sideWall.position.set(sx, 2.3, 0);
    sideWall.receiveShadow = true;
    hubGroup.add(sideWall);

    for (const sz of [-12.5, 0, 12.5]) {
      const col = new THREE.Mesh(colGeo, hubSteelMat);
      col.position.set(sx, 4.1, sz);
      hubGroup.add(col);
    }
  }

  // Warm overhead LED bay tubes underneath the canopy
  const tubeGeo = track(new THREE.BoxGeometry(14.5, 0.16, 0.55));
  for (const sz of [-9, -3, 3, 9]) {
    const tube = new THREE.Mesh(tubeGeo, hubAmberStripMat);
    tube.position.set(0, 7.9, sz);
    hubGroup.add(tube);
  }

  // Soft warm bay ground light pool
  const hubPoolTex = track(createRadialGlowTexture('rgba(255, 198, 92, 0.45)', 'rgba(255, 160, 40, 0.0)'));
  const hubPoolGeo = track(new THREE.PlaneGeometry(34, 42));
  hubPoolGeo.rotateX(-Math.PI / 2);
  const hubPoolMat = track(
    new THREE.MeshBasicMaterial({
      map: hubPoolTex,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  const hubPool = new THREE.Mesh(hubPoolGeo, hubPoolMat);
  hubPool.position.set(0, 0.045, -4);
  hubGroup.add(hubPool);

  // Subtle amber pit-lane guide lines inside the Garage Hub apron (stop well short of z=120 crosswalk)
  const guideGeo = track(new THREE.PlaneGeometry(0.38, 12.0));
  guideGeo.rotateX(-Math.PI / 2);
  const guideMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  for (const sx of [-4.4, 4.4]) {
    const gMesh = new THREE.Mesh(guideGeo, guideMat);
    gMesh.position.set(sx, 0.032, -8);
    hubGroup.add(gMesh);
  }

  root.add(hubGroup);

  // =========================================================================
  // 8. FIVE GLOWING CHECKPOINT BEACONS
  // =========================================================================
  const beaconColTex = track(createBeaconColumnTexture());
  const colCylGeo = track(new THREE.CylinderGeometry(8.5, 9.5, 52, 24, 1, true));
  const ringTorusGeo = track(new THREE.TorusGeometry(9.6, 0.45, 8, 36));
  ringTorusGeo.rotateX(Math.PI / 2);
  const chevGeo = track(new THREE.OctahedronGeometry(2.6, 0));
  const cpGroundTex = track(createRadialGlowTexture('rgba(255,255,255,0.65)', 'rgba(255,255,255,0)'));
  const cpGroundGeo = track(new THREE.PlaneGeometry(24, 24));
  cpGroundGeo.rotateX(-Math.PI / 2);

  const checkpoints: CheckpointVisual[] = world.checkpoints.map((cp) => {
    const g = new THREE.Group();
    g.position.set(cp.x, 0, cp.z);

    const columnMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        map: beaconColTex,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const columnMesh = new THREE.Mesh(colCylGeo, columnMat);
    columnMesh.position.y = 26;
    g.add(columnMesh);

    const ringMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.95,
      })
    );
    const ringMesh = new THREE.Mesh(ringTorusGeo, ringMat);
    ringMesh.position.y = 0.55;
    g.add(ringMesh);

    const chevronMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.95,
      })
    );
    const chevronMesh = new THREE.Mesh(chevGeo, chevronMat);
    chevronMesh.position.y = 11.5;
    g.add(chevronMesh);

    const groundGlowMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        map: cpGroundTex,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      })
    );
    const groundGlowMesh = new THREE.Mesh(cpGroundGeo, groundGlowMat);
    groundGlowMesh.position.y = 0.05;
    g.add(groundGlowMesh);

    root.add(g);
    return {
      group: g,
      columnMesh,
      columnMat,
      ringMesh,
      ringMat,
      chevronMesh,
      chevronMat,
      groundGlowMesh,
      groundGlowMat,
    };
  });

  const activeColor = new THREE.Color(0x22d3ee); // crisp electric cyan for active target
  const idleColor = new THREE.Color(0xf59e0b);   // muted warm amber for upcoming checkpoints

  const updateCheckpoints = (activeIndex: number, elapsed: number) => {
    for (let i = 0; i < checkpoints.length; i++) {
      const visual = checkpoints[i];
      const isActive = i === activeIndex;
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * (isActive ? 4.2 : 1.8) + i);

      if (isActive) {
        visual.columnMat.color.copy(activeColor);
        visual.columnMat.opacity = 0.52 + pulse * 0.28;
        visual.columnMesh.scale.set(1 + pulse * 0.04, 1.15, 1 + pulse * 0.04);

        visual.ringMat.color.copy(activeColor);
        visual.ringMat.opacity = 0.95;
        visual.ringMesh.scale.setScalar(1.0 + pulse * 0.08);
        visual.ringMesh.position.y = 0.6 + pulse * 0.5;

        visual.chevronMat.color.copy(activeColor);
        visual.chevronMesh.visible = true;
        visual.chevronMesh.position.y = 12.2 + Math.sin(elapsed * 3.4) * 1.4;
        visual.chevronMesh.rotation.y = elapsed * 2.2;

        visual.groundGlowMat.color.copy(activeColor);
        visual.groundGlowMat.opacity = 0.52 + pulse * 0.24;
      } else {
        visual.columnMat.color.copy(idleColor);
        visual.columnMat.opacity = 0.14 + pulse * 0.06;
        visual.columnMesh.scale.set(0.75, 0.5, 0.75);

        visual.ringMat.color.copy(idleColor);
        visual.ringMat.opacity = 0.36;
        visual.ringMesh.scale.setScalar(0.9);
        visual.ringMesh.position.y = 0.35;

        visual.chevronMesh.visible = false;

        visual.groundGlowMat.color.copy(idleColor);
        visual.groundGlowMat.opacity = 0.18;
      }
    }
  };

  const updateWater = (elapsed: number) => {
    skyMat.uniforms.uTime.value = elapsed;
    waterMat.uniforms.uTime.value = elapsed;
  };

  let envLampFactor = 1.0;
  let lastHaloBoost = 1.0;
  let lastEnvMul = 1.0;
  let lastRoadEnv = 1.45;
  let trafficHeadlightsOn = true;

  const setQualityLook = (opts: QualityLookOptions) => {
    lastHaloBoost = opts.haloOpacityBoost;
    lastEnvMul = opts.envMapIntensityMul;
    const targetAniso = Math.max(1, Math.min(maxHwAniso, opts.anisotropyCap));
    for (let i = 0; i < anisoTextures.length; i++) {
      const t = anisoTextures[i];
      if (t.anisotropy !== targetAniso) {
        t.anisotropy = targetAniso;
        t.needsUpdate = true;
      }
    }
    glowPoolMat.opacity = Math.min(0.9, 0.65 * lastHaloBoost * envLampFactor);
    hubPoolMat.opacity = Math.min(0.85, 0.55 * lastHaloBoost * Math.max(0.25, envLampFactor));

    // Toggle wet reflective puddles vs uniform dry asphalt roughness map
    const roadRough = opts.puddlesEnabled ? asphaltTex.roughnessMap : asphaltTex.dryRoughnessMap;
    if (roadDeckMat.roughnessMap !== roadRough) {
      roadDeckMat.roughnessMap = roadRough;
      roadDeckMat.needsUpdate = true;
    }
    const cwRough = opts.puddlesEnabled ? cwAsphaltTex.roughnessMap : cwAsphaltTex.dryRoughnessMap;
    if (cwDeckMat.roughnessMap !== cwRough) {
      cwDeckMat.roughnessMap = cwRough;
      cwDeckMat.needsUpdate = true;
    }
    const apRough = opts.puddlesEnabled ? apronAsphaltTex.roughnessMap : apronAsphaltTex.dryRoughnessMap;
    if (apronMat.roughnessMap !== apRough) {
      apronMat.roughnessMap = apRough;
      apronMat.needsUpdate = true;
    }

    // Clouds & ocean ripple fidelity
    skyMat.uniforms.uCloudsEnabled.value = opts.cloudsEnabled ? 1.0 : 0.0;
    if (opts.waterQuality === 'flat') {
      waterMat.uniforms.uWaveStrength.value = 0.0;
      waterMat.uniforms.uDetailOctaves.value = 0.0;
    } else if (opts.waterQuality === 'ripples') {
      waterMat.uniforms.uWaveStrength.value = 0.92;
      waterMat.uniforms.uDetailOctaves.value = 0.65;
    } else {
      waterMat.uniforms.uWaveStrength.value = 1.2;
      waterMat.uniforms.uDetailOctaves.value = 1.0;
    }

    // Scale PBR reflection intensity across roads, bridge, skyscrapers, and distant skyline
    roadDeckMat.envMapIntensity = lastRoadEnv * lastEnvMul;
    cwDeckMat.envMapIntensity = lastRoadEnv * lastEnvMul;
    apronMat.envMapIntensity = lastRoadEnv * lastEnvMul;
    for (let i = 0; i < wallMaterials.length; i++) {
      const wm = wallMaterials[i];
      wm.mat.envMapIntensity = wm.baseEnv * lastEnvMul;
    }
    if (distantTowerMat) {
      distantTowerMat.envMapIntensity = 1.5 * lastEnvMul;
    }
  };

  // =========================================================================
  // 9. LIVING CITY: TREES, NEON BILLBOARDS, TRAFFIC SIGNALS, HARBOR CRANES,
  //    GLIDING BOATS, SKY HELICOPTER, AND LIVE AMBIENT TRAFFIC
  // =========================================================================

  // 9A. Night-lit urban street & park trees (organic faceted canopies, batched InstancedMesh)
  const trunkGeo = track(new THREE.CylinderGeometry(0.18, 0.28, 3.2, 6));
  const trunkMat = track(new THREE.MeshStandardMaterial({ color: 0x45372b, roughness: 0.92 }));
  const crownRoundGeo = track(new THREE.DodecahedronGeometry(1.95, 0));
  crownRoundGeo.scale(1.18, 0.68, 1.12);
  const crownTallGeo = track(new THREE.ConeGeometry(1.55, 4.8, 7));
  const crownMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1b3a36, // moody twilight blue-emerald foliage
      roughness: 0.88,
      metalness: 0.04,
    })
  );
  if (world.trees.length > 0) {
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, world.trees.length);
    const roundTrees = world.trees.filter((t) => t.variant === 0);
    const tallTrees = world.trees.filter((t) => t.variant === 1);
    world.trees.forEach((tr, i) => {
      dummy.position.set(tr.x, 1.7 * tr.scale, tr.z);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(tr.scale, tr.scale, tr.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    root.add(trunkInst);

    if (roundTrees.length > 0) {
      const rInst = new THREE.InstancedMesh(crownRoundGeo, crownMat, roundTrees.length);
      roundTrees.forEach((tr, i) => {
        dummy.position.set(tr.x, 4.6 * tr.scale, tr.z);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.set(tr.scale, tr.scale * 0.92, tr.scale);
        dummy.updateMatrix();
        rInst.setMatrixAt(i, dummy.matrix);
      });
      rInst.instanceMatrix.needsUpdate = true;
      rInst.computeBoundingSphere();
      root.add(rInst);
    }
    if (tallTrees.length > 0) {
      const tInst = new THREE.InstancedMesh(crownTallGeo, crownMat, tallTrees.length);
      tallTrees.forEach((tr, i) => {
        dummy.position.set(tr.x, 5.2 * tr.scale, tr.z);
        dummy.rotation.set(0, i * 1.3, 0);
        dummy.scale.set(tr.scale, tr.scale, tr.scale);
        dummy.updateMatrix();
        tInst.setMatrixAt(i, dummy.matrix);
      });
      tInst.instanceMatrix.needsUpdate = true;
      tInst.computeBoundingSphere();
      root.add(tInst);
    }
  }

  // 9A-2. Dense Miami Coastal Palm Trees (curved InstancedMesh trunks + arching frond crowns)
  const palmFrondMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2e7d47,
      roughness: 0.72,
      metalness: 0.05,
      side: THREE.DoubleSide,
    })
  );
  if (world.palmTrees.length > 0) {
    const palmTrunkMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x8f7e68,
        roughness: 0.9,
        metalness: 0.02,
      })
    );
    const coconutMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x4d3420,
        roughness: 0.85,
      })
    );

    const segGeo = track(new THREE.CylinderGeometry(0.18, 0.25, 3.0, 6));
    const frondGeo = track(new THREE.BufferGeometry());
    const frondVerts = new Float32Array([
      -0.08, 0.0, 0.0,   0.08, 0.0, 0.0,   -0.46, 0.42, 1.35,
       0.08, 0.0, 0.0,   0.46, 0.42, 1.35, -0.46, 0.42, 1.35,
      -0.46, 0.42, 1.35, 0.46, 0.42, 1.35, -0.34, 0.05, 2.75,
       0.46, 0.42, 1.35, 0.34, 0.05, 2.75, -0.34, 0.05, 2.75,
      -0.34, 0.05, 2.75, 0.34, 0.05, 2.75,  0.0, -0.82, 3.95,
    ]);
    frondGeo.setAttribute('position', new THREE.BufferAttribute(frondVerts, 3));
    frondGeo.computeVertexNormals();
    const cocoGeo = track(new THREE.SphereGeometry(0.18, 5, 4));

    const pCount = world.palmTrees.length;
    const segsPerPalm = 3;
    const frondsPerPalm = 8;
    const cocosPerPalm = 3;

    const pTrunkInst = new THREE.InstancedMesh(segGeo, palmTrunkMat, pCount * segsPerPalm);
    const pFrondInst = new THREE.InstancedMesh(frondGeo, palmFrondMat, pCount * frondsPerPalm);
    const pCocoInst = new THREE.InstancedMesh(cocoGeo, coconutMat, pCount * cocosPerPalm);
    pTrunkInst.castShadow = true;
    pTrunkInst.receiveShadow = true;
    pFrondInst.castShadow = true;

    const pCol = new THREE.Color();
    const pUp = new THREE.Vector3(0, 1, 0);
    const pDir = new THREE.Vector3();
    const pQuat = new THREE.Quaternion();
    const pEuler = new THREE.Euler();

    let segIdx = 0;
    let frondIdx = 0;
    let cocoIdx = 0;

    for (let i = 0; i < pCount; i++) {
      const tr = world.palmTrees[i];
      const sc = tr.scale;
      const segLen = 2.85 * sc;
      const yaw = tr.rotationY;
      const leanX = Math.sin(yaw);
      const leanZ = Math.cos(yaw);

      let cx = tr.x;
      let cy = tr.groundY;
      let cz = tr.z;
      for (let s = 0; s < segsPerPalm; s++) {
        const tilt = tr.lean * (0.55 + s * 0.65);
        const dx = leanX * Math.sin(tilt);
        const dy = Math.cos(tilt);
        const dz = leanZ * Math.sin(tilt);

        const taper = 1.0 - s * 0.16;
        pDir.set(dx, dy, dz).normalize();
        pQuat.setFromUnitVectors(pUp, pDir);
        dummy.position.set(cx + dx * segLen * 0.5, cy + dy * segLen * 0.5, cz + dz * segLen * 0.5);
        dummy.quaternion.copy(pQuat);
        dummy.scale.set(sc * taper, sc * 0.98, sc * taper);
        dummy.updateMatrix();
        pTrunkInst.setMatrixAt(segIdx++, dummy.matrix);

        cx += dx * segLen * 0.94;
        cy += dy * segLen * 0.94;
        cz += dz * segLen * 0.94;
      }

      const tintShift = 0.88 + ((i * 37) % 100) * 0.0024;
      for (let f = 0; f < frondsPerPalm; f++) {
        const fYaw = yaw + (f / frondsPerPalm) * Math.PI * 2 + (f % 2) * 0.14;
        const fPitch = f % 2 === 0 ? -0.18 : 0.22;
        const fScale = sc * (f % 2 === 0 ? 1.06 : 0.88);
        pEuler.set(fPitch, fYaw, 0, 'YXZ');
        dummy.position.set(cx, cy - 0.08 * sc, cz);
        dummy.quaternion.setFromEuler(pEuler);
        dummy.scale.set(fScale, fScale, fScale);
        dummy.updateMatrix();
        pFrondInst.setMatrixAt(frondIdx, dummy.matrix);
        pCol.setRGB(tintShift * 0.96, tintShift * 1.04, tintShift * 0.92);
        pFrondInst.setColorAt(frondIdx, pCol);
        frondIdx++;
      }

      for (let c = 0; c < cocosPerPalm; c++) {
        const cAng = yaw + (c / cocosPerPalm) * Math.PI * 2;
        dummy.position.set(
          cx + Math.cos(cAng) * 0.28 * sc,
          cy - 0.28 * sc,
          cz + Math.sin(cAng) * 0.28 * sc
        );
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        pCocoInst.setMatrixAt(cocoIdx++, dummy.matrix);
      }
    }

    pTrunkInst.instanceMatrix.needsUpdate = true;
    pTrunkInst.computeBoundingSphere();
    pFrondInst.instanceMatrix.needsUpdate = true;
    if (pFrondInst.instanceColor) pFrondInst.instanceColor.needsUpdate = true;
    pFrondInst.computeBoundingSphere();
    pCocoInst.instanceMatrix.needsUpdate = true;
    pCocoInst.computeBoundingSphere();
    root.add(pTrunkInst, pFrondInst, pCocoInst);
  }

  // 9B. Glowing Neon Billboards mounted on prominent facades
  const bbTexList = ([0, 1, 2, 3] as const).map((s) =>
    trackAniso(createNeonBillboardTexture(s, maxAniso))
  );
  const bbMats = bbTexList.map((tex) =>
    track(
      new THREE.MeshBasicMaterial({
        map: tex,
      })
    )
  );
  const bbBackMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 }));
  for (const bb of world.billboards) {
    const faceGeo = track(new THREE.PlaneGeometry(bb.width, bb.height));
    const frameGeo = track(new THREE.BoxGeometry(bb.width + 0.6, bb.height + 0.6, 0.35));
    const holder = new THREE.Group();
    holder.position.set(bb.x, bb.y, bb.z);
    holder.rotation.y = bb.rotationY;

    const frame = new THREE.Mesh(frameGeo, bbBackMat);
    frame.position.z = -0.2;
    holder.add(frame);

    const panel = new THREE.Mesh(faceGeo, bbMats[bb.style]);
    holder.add(panel);
    root.add(holder);
  }

  // 9C. Animated Intersection Traffic Signal Gantries (double-sided glowing LED lenses)
  const sigPoleGeo = track(new THREE.CylinderGeometry(0.11, 0.14, 6.4, 6));
  const sigArmGeo = track(new THREE.BoxGeometry(4.4, 0.16, 0.16));
  const sigHeadGeo = track(new THREE.BoxGeometry(0.56, 1.48, 0.34));
  const sigLensGeo = track(new THREE.SphereGeometry(0.19, 8, 8));
  const sigRedMat = track(new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
  const sigAmbMat = track(new THREE.MeshBasicMaterial({ color: 0xffb703 }));
  const sigGrnMat = track(new THREE.MeshBasicMaterial({ color: 0x22e58a }));

  const sigCount = world.trafficSignals.length;
  let sigRedInst: THREE.InstancedMesh | null = null;
  let sigAmbInst: THREE.InstancedMesh | null = null;
  let sigGrnInst: THREE.InstancedMesh | null = null;

  if (sigCount > 0) {
    const spInst = new THREE.InstancedMesh(sigPoleGeo, poleMat, sigCount);
    const saInst = new THREE.InstancedMesh(sigArmGeo, poleMat, sigCount);
    const shInst = new THREE.InstancedMesh(sigHeadGeo, poleMat, sigCount);
    sigRedInst = new THREE.InstancedMesh(sigLensGeo, sigRedMat, sigCount * 2);
    sigAmbInst = new THREE.InstancedMesh(sigLensGeo, sigAmbMat, sigCount * 2);
    sigGrnInst = new THREE.InstancedMesh(sigLensGeo, sigGrnMat, sigCount * 2);

    world.trafficSignals.forEach((sig, i) => {
      const cosR = Math.cos(sig.rotationY);
      const sinR = Math.sin(sig.rotationY);
      dummy.position.set(sig.x, 3.2, sig.z);
      dummy.rotation.set(0, sig.rotationY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      spInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(sig.x + cosR * 2.1, 6.2, sig.z - sinR * 2.1);
      dummy.updateMatrix();
      saInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(sig.x + cosR * 4.0, 5.7, sig.z - sinR * 4.0);
      dummy.updateMatrix();
      shInst.setMatrixAt(i, dummy.matrix);
    });
    spInst.instanceMatrix.needsUpdate = true;
    saInst.instanceMatrix.needsUpdate = true;
    shInst.instanceMatrix.needsUpdate = true;
    root.add(spInst, saInst, shInst, sigRedInst, sigAmbInst, sigGrnInst);
  }

  // 9D. Distant Harbor Gantry Cranes framing the northern waterfront
  const craneMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.65, metalness: 0.45 })
  );
  const craneLegGeo = track(new THREE.BoxGeometry(1.8, 38, 1.8));
  const craneBoomGeo = track(new THREE.BoxGeometry(4.2, 2.2, 54));
  const craneWarnGeo = track(new THREE.SphereGeometry(0.65, 6, 6));
  const craneWarnMat = track(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const craneBeacons: THREE.Mesh[] = [];

  for (const cr of world.harborCranes) {
    const cg = new THREE.Group();
    cg.position.set(cr.x, 0, cr.z);
    cg.rotation.y = cr.rotationY;
    for (const sx of [-6.5, 6.5]) {
      for (const sz of [-5, 5]) {
        const leg = new THREE.Mesh(craneLegGeo, craneMat);
        leg.position.set(sx, 19, sz);
        cg.add(leg);
      }
    }
    const boom = new THREE.Mesh(craneBoomGeo, craneMat);
    boom.position.set(0, 34, -12);
    cg.add(boom);

    const warn = new THREE.Mesh(craneWarnGeo, craneWarnMat);
    warn.position.set(0, 39.2, 0);
    cg.add(warn);
    craneBeacons.push(warn);
    root.add(cg);
  }

  // 9E. Gliding Harbor Vessels outside the seawall
  const boatHullMat = track(new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.7 }));
  const boatCabMat = track(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6 }));
  const boatGlowWhite = track(new THREE.MeshBasicMaterial({ color: 0xfef3c7 }));
  const boatGlowRed = track(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const boats: { group: THREE.Group; radius: number; angle: number; speed: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const bg = new THREE.Group();
    const bHull = new THREE.Mesh(track(new THREE.BoxGeometry(8, 3.2, 24)), boatHullMat);
    bHull.position.y = 0.2;
    bg.add(bHull);
    const cab = new THREE.Mesh(track(new THREE.BoxGeometry(5.5, 4.2, 8)), boatCabMat);
    cab.position.set(0, 3.6, -2);
    bg.add(cab);
    const mastLight = new THREE.Mesh(track(new THREE.SphereGeometry(0.55, 6, 6)), boatGlowWhite);
    mastLight.position.set(0, 6.8, -2);
    bg.add(mastLight);
    const bowLight = new THREE.Mesh(track(new THREE.SphereGeometry(0.42, 6, 6)), boatGlowRed);
    bowLight.position.set(-2.5, 2.2, 11.5);
    bg.add(bowLight);
    root.add(bg);
    boats.push({
      group: bg,
      radius: 1120 + i * 95,
      angle: 0.45 + i * 1.45,
      speed: 0.01 + i * 0.004,
    });
  }

  // 9F. Distant High-Altitude Night Helicopter patrolling above the skyline
  const heliGroup = new THREE.Group();
  const heliBody = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.6, 2.0, 6.2)),
    track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 }))
  );
  heliGroup.add(heliBody);
  const heliRotor = new THREE.Mesh(
    track(new THREE.BoxGeometry(10.5, 0.14, 0.55)),
    track(new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.5 }))
  );
  heliRotor.position.y = 1.45;
  heliGroup.add(heliRotor);
  const heliStrobe = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.55, 6, 6)),
    track(new THREE.MeshBasicMaterial({ color: 0xf43f5e }))
  );
  heliStrobe.position.set(0, 1.8, -2.5);
  heliGroup.add(heliStrobe);
  const heliSearch = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.65, 6, 6)),
    track(new THREE.MeshBasicMaterial({ color: 0xfef9c3 }))
  );
  heliSearch.position.set(0, -1.1, 2.4);
  heliGroup.add(heliSearch);
  root.add(heliGroup);

  // 9G. Sculpted Live Ambient City Traffic Vehicles (real body profiles, sloped windshields, spinning wheels + rims!)
  const MAX_TRAFFIC = 68;

  // Sculpted normalized sedan/coupe profile extruded along width (length -0.5..+0.5, height 0..1, facing -Z)
  const carHullShape = new THREE.Shape();
  carHullShape.moveTo(-0.5, 0.14);
  carHullShape.lineTo(0.49, 0.14);
  carHullShape.lineTo(0.51, 0.44);
  carHullShape.lineTo(0.45, 0.64); // sloped nose
  carHullShape.lineTo(0.18, 0.72); // hood
  carHullShape.lineTo(-0.28, 0.76); // beltline
  carHullShape.lineTo(-0.49, 0.72); // trunk edge
  carHullShape.lineTo(-0.51, 0.34);
  carHullShape.closePath();
  const sculptedHullGeo = track(new THREE.ExtrudeGeometry(carHullShape, { depth: 1.0, bevelEnabled: false }));
  sculptedHullGeo.translate(0, 0, -0.5);
  sculptedHullGeo.rotateY(Math.PI / 2);

  // Sloped tinted greenhouse cabin extruded along width
  const carCabShape = new THREE.Shape();
  carCabShape.moveTo(-0.34, 0.0);
  carCabShape.lineTo(0.26, 0.0);
  carCabShape.lineTo(0.10, 0.56); // raked windshield
  carCabShape.lineTo(-0.20, 0.56); // roof
  carCabShape.closePath();
  const sculptedCabGeo = track(new THREE.ExtrudeGeometry(carCabShape, { depth: 1.0, bevelEnabled: false }));
  sculptedCabGeo.translate(0, 0, -0.5);
  sculptedCabGeo.rotateY(Math.PI / 2);

  const trafWheelGeo = track(new THREE.CylinderGeometry(0.34, 0.34, 0.25, 10));
  trafWheelGeo.rotateZ(Math.PI / 2);
  const trafRimGeo = track(new THREE.CylinderGeometry(0.2, 0.2, 0.27, 8));
  trafRimGeo.rotateZ(Math.PI / 2);
  const trafBumperGeo = track(new THREE.BoxGeometry(1.01, 0.16, 1.03));
  const trafLightGeo = track(new THREE.BoxGeometry(0.34, 0.16, 0.1));
  const trafHeadMat = track(new THREE.MeshBasicMaterial({ color: 0xfef9e7 }));
  const trafTailMat = track(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const trafTaxiTopMat = track(new THREE.MeshBasicMaterial({ color: 0xffe066 }));
  const trafBodyMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.48, roughness: 0.26, envMapIntensity: 1.15 })
  );
  const trafCabMat = track(
    new THREE.MeshStandardMaterial({ color: 0x0f1d30, metalness: 0.35, roughness: 0.12, envMapIntensity: 1.55 })
  );
  const trafTireMat = track(new THREE.MeshLambertMaterial({ color: 0x151820 }));
  const trafRimMat = track(new THREE.MeshLambertMaterial({ color: 0xbac4d4 }));
  const trafPoolTex = track(createHeadlightPoolTexture());
  const trafPoolGeo = track(new THREE.PlaneGeometry(3.8, 12));
  trafPoolGeo.rotateX(-Math.PI / 2);
  const trafPoolMat = track(
    new THREE.MeshBasicMaterial({
      map: trafPoolTex,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );

  const trafBodyInst = new THREE.InstancedMesh(sculptedHullGeo, trafBodyMat, MAX_TRAFFIC);
  const trafCabInst = new THREE.InstancedMesh(sculptedCabGeo, trafCabMat, MAX_TRAFFIC);
  const trafBumperInst = new THREE.InstancedMesh(trafBumperGeo, trafTireMat, MAX_TRAFFIC);
  const trafWheelInst = new THREE.InstancedMesh(trafWheelGeo, trafTireMat, MAX_TRAFFIC * 4);
  const trafRimInst = new THREE.InstancedMesh(trafRimGeo, trafRimMat, MAX_TRAFFIC * 4);
  const trafHeadInst = new THREE.InstancedMesh(trafLightGeo, trafHeadMat, MAX_TRAFFIC * 2);
  const trafTailInst = new THREE.InstancedMesh(trafLightGeo, trafTailMat, MAX_TRAFFIC * 2);
  const trafPoolInst = new THREE.InstancedMesh(trafPoolGeo, trafPoolMat, MAX_TRAFFIC);
  const trafSignGeo = track(new THREE.BoxGeometry(0.68, 0.22, 0.34));
  const trafSignInst = new THREE.InstancedMesh(trafSignGeo, trafTaxiTopMat, MAX_TRAFFIC);
  trafBodyInst.castShadow = true;
  trafBodyInst.frustumCulled = false;
  trafCabInst.frustumCulled = false;
  trafBumperInst.frustumCulled = false;
  trafWheelInst.frustumCulled = false;
  trafRimInst.frustumCulled = false;
  trafHeadInst.frustumCulled = false;
  trafTailInst.frustumCulled = false;
  trafPoolInst.frustumCulled = false;
  trafSignInst.frustumCulled = false;
  root.add(
    trafBodyInst,
    trafCabInst,
    trafBumperInst,
    trafWheelInst,
    trafRimInst,
    trafHeadInst,
    trafTailInst,
    trafPoolInst,
    trafSignInst
  );

  // 9H. Curb-Parked Sculpted City Cars (body + sloped windshield + 4 real wheels along wide avenues)
  if (world.parkedCars.length > 0) {
    const pkCount = world.parkedCars.length;
    const pkBodyInst = new THREE.InstancedMesh(sculptedHullGeo, trafBodyMat, pkCount);
    const pkCabInst = new THREE.InstancedMesh(sculptedCabGeo, trafCabMat, pkCount);
    const pkWheelInst = new THREE.InstancedMesh(trafWheelGeo, trafTireMat, pkCount * 4);
    const pkRimInst = new THREE.InstancedMesh(trafRimGeo, trafRimMat, pkCount * 4);
    const pkCol = new THREE.Color();
    world.parkedCars.forEach((pc, i) => {
      const sinH = Math.sin(pc.heading);
      const cosH = Math.cos(pc.heading);
      const fwdX = -sinH;
      const fwdZ = -cosH;
      const rightX = cosH;
      const rightZ = -sinH;
      const isVan = pc.archetype === 'van';
      const isCoupe = pc.archetype === 'coupe';
      const len = isVan ? 5.0 : isCoupe ? 4.1 : 4.5;
      const wid = isVan ? 2.04 : 1.86;
      const bodyH = isVan ? 1.56 : isCoupe ? 0.88 : 1.02;
      dummy.position.set(pc.x, 0.22, pc.z);
      dummy.rotation.set(0, pc.heading, 0);
      dummy.scale.set(wid, bodyH, len);
      dummy.updateMatrix();
      pkBodyInst.setMatrixAt(i, dummy.matrix);
      pkBodyInst.setColorAt(i, pkCol.setHex(pc.colorHex));

      dummy.position.set(pc.x - fwdX * (isCoupe ? 0.22 : 0.08), 0.22 + bodyH * 0.72, pc.z - fwdZ * (isCoupe ? 0.22 : 0.08));
      dummy.scale.set(wid * 0.84, isVan ? 1.05 : isCoupe ? 0.88 : 0.96, isVan ? len * 1.15 : len * 0.92);
      dummy.updateMatrix();
      pkCabInst.setMatrixAt(i, dummy.matrix);

      const axZ = len * 0.3;
      const trX = wid * 0.46;
      for (let w = 0; w < 4; w++) {
        const sx = w % 2 === 0 ? -trX : trX;
        const sz = w < 2 ? axZ : -axZ;
        dummy.position.set(pc.x + fwdX * sz + rightX * sx, 0.34, pc.z + fwdZ * sz + rightZ * sx);
        dummy.rotation.set(0, pc.heading, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        pkWheelInst.setMatrixAt(i * 4 + w, dummy.matrix);
        pkRimInst.setMatrixAt(i * 4 + w, dummy.matrix);
      }
    });
    pkBodyInst.instanceMatrix.needsUpdate = true;
    if (pkBodyInst.instanceColor) pkBodyInst.instanceColor.needsUpdate = true;
    pkCabInst.instanceMatrix.needsUpdate = true;
    pkWheelInst.instanceMatrix.needsUpdate = true;
    pkRimInst.instanceMatrix.needsUpdate = true;
    pkBodyInst.computeBoundingSphere();
    pkCabInst.computeBoundingSphere();
    pkWheelInst.computeBoundingSphere();
    pkRimInst.computeBoundingSphere();
    root.add(pkBodyInst, pkCabInst, pkWheelInst, pkRimInst);
  }

  // 9I. Real-life Sidewalk Props (bus stop shelters, cafe patio tables, hydrants, trash cans, news boxes)
  const busStops = world.streetProps.filter((p) => p.kind === 'bus_stop');
  const cafeTables = world.streetProps.filter((p) => p.kind === 'cafe_table');
  const hydrants = world.streetProps.filter((p) => p.kind === 'hydrant');
  const trashCans = world.streetProps.filter((p) => p.kind === 'trash_can');
  const newsBoxes = world.streetProps.filter((p) => p.kind === 'news_box');

  if (busStops.length > 0) {
    const bsRoofMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.55, roughness: 0.4 }));
    const bsGlassMat = track(new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.28 }));
    const bsAdMat = track(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    const bsRoofInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(4.2, 0.16, 1.8)), bsRoofMat, busStops.length);
    const bsGlassInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(4.0, 2.3, 0.1)), bsGlassMat, busStops.length);
    const bsAdInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(0.14, 1.7, 1.15)), bsAdMat, busStops.length);
    busStops.forEach((bs, i) => {
      const cosR = Math.cos(bs.rotationY);
      const sinR = Math.sin(bs.rotationY);
      dummy.position.set(bs.x, 2.55, bs.z);
      dummy.rotation.set(0, bs.rotationY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bsRoofInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(bs.x + sinR * 0.72, 1.38, bs.z + cosR * 0.72);
      dummy.updateMatrix();
      bsGlassInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(bs.x + cosR * 1.95, 1.35, bs.z - sinR * 1.95);
      dummy.updateMatrix();
      bsAdInst.setMatrixAt(i, dummy.matrix);
    });
    bsRoofInst.instanceMatrix.needsUpdate = true;
    bsGlassInst.instanceMatrix.needsUpdate = true;
    bsAdInst.instanceMatrix.needsUpdate = true;
    root.add(bsRoofInst, bsGlassInst, bsAdInst);
  }
  if (cafeTables.length > 0) {
    const cfTopMat = track(new THREE.MeshLambertMaterial({ color: 0xf1f5f9 }));
    const cfUmbMat = track(new THREE.MeshLambertMaterial({ color: 0x0f766e }));
    const cfTopInst = new THREE.InstancedMesh(track(new THREE.CylinderGeometry(0.68, 0.68, 0.08, 10)), cfTopMat, cafeTables.length);
    const cfPoleInst = new THREE.InstancedMesh(track(new THREE.CylinderGeometry(0.06, 0.08, 2.5, 6)), poleMat, cafeTables.length);
    const cfUmbInst = new THREE.InstancedMesh(track(new THREE.ConeGeometry(1.35, 0.55, 8)), cfUmbMat, cafeTables.length);
    cafeTables.forEach((cf, i) => {
      dummy.position.set(cf.x, 0.98, cf.z);
      dummy.rotation.set(0, cf.rotationY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cfTopInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(cf.x, 1.45, cf.z);
      dummy.updateMatrix();
      cfPoleInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(cf.x, 2.65, cf.z);
      dummy.updateMatrix();
      cfUmbInst.setMatrixAt(i, dummy.matrix);
    });
    cfTopInst.instanceMatrix.needsUpdate = true;
    cfPoleInst.instanceMatrix.needsUpdate = true;
    cfUmbInst.instanceMatrix.needsUpdate = true;
    root.add(cfTopInst, cfPoleInst, cfUmbInst);
  }
  if (hydrants.length > 0) {
    const hyMat = track(new THREE.MeshLambertMaterial({ color: 0xdc2626 }));
    const hyInst = new THREE.InstancedMesh(track(new THREE.CylinderGeometry(0.16, 0.2, 0.78, 7)), hyMat, hydrants.length);
    hydrants.forEach((h, i) => {
      dummy.position.set(h.x, 0.6, h.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hyInst.setMatrixAt(i, dummy.matrix);
    });
    hyInst.instanceMatrix.needsUpdate = true;
    root.add(hyInst);
  }
  if (trashCans.length > 0) {
    const tcMat = track(new THREE.MeshLambertMaterial({ color: 0x334155 }));
    const tcInst = new THREE.InstancedMesh(track(new THREE.CylinderGeometry(0.26, 0.22, 0.92, 8)), tcMat, trashCans.length);
    trashCans.forEach((tc, i) => {
      dummy.position.set(tc.x, 0.68, tc.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tcInst.setMatrixAt(i, dummy.matrix);
    });
    tcInst.instanceMatrix.needsUpdate = true;
    root.add(tcInst);
  }
  if (newsBoxes.length > 0) {
    const nbMat = track(new THREE.MeshLambertMaterial({ color: 0x1d4ed8 }));
    const nbInst = new THREE.InstancedMesh(track(new THREE.BoxGeometry(0.56, 1.15, 0.48)), nbMat, newsBoxes.length);
    newsBoxes.forEach((nb, i) => {
      dummy.position.set(nb.x, 0.78, nb.z);
      dummy.rotation.set(0, nb.rotationY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      nbInst.setMatrixAt(i, dummy.matrix);
    });
    nbInst.instanceMatrix.needsUpdate = true;
    root.add(nbInst);
  }

  // 9J. Elevated District 04 Metro Loop & Animated 4-Car Train
  const ml = world.metroLoop;
  const mlHalf = ml.halfSize;
  const mlY = ml.railY;
  const mlBeamMat = track(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.72, metalness: 0.35 }));
  const mlTrackLen = mlHalf * 2 + 4.2;
  const mlBeamGeo = track(new THREE.BoxGeometry(mlTrackLen, 1.35, 3.8));
  for (const s of [-1, 1]) {
    const beamZ = new THREE.Mesh(mlBeamGeo, mlBeamMat);
    beamZ.position.set(0, mlY - 0.7, s * mlHalf);
    root.add(beamZ);

    const beamX = new THREE.Mesh(mlBeamGeo, mlBeamMat);
    beamX.position.set(s * mlHalf, mlY - 0.7, 0);
    beamX.rotation.y = Math.PI * 0.5;
    root.add(beamX);
  }
  // Support piers straddling the outer edges of the avenues (zero road blockage!)
  const mlPierPts: { x: number; z: number }[] = [];
  for (let p = -mlHalf; p <= mlHalf; p += 40) {
    mlPierPts.push({ x: p, z: -mlHalf });
    mlPierPts.push({ x: p, z: mlHalf });
    if (Math.abs(p) < mlHalf) {
      mlPierPts.push({ x: -mlHalf, z: p });
      mlPierPts.push({ x: mlHalf, z: p });
    }
  }
  const mlPierGeo = track(new THREE.BoxGeometry(1.5, mlY - 1.2, 1.5));
  const mlPierInst = new THREE.InstancedMesh(mlPierGeo, mlBeamMat, mlPierPts.length);
  mlPierPts.forEach((pt, i) => {
    dummy.position.set(pt.x, (mlY - 1.2) * 0.5, pt.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    mlPierInst.setMatrixAt(i, dummy.matrix);
  });
  mlPierInst.instanceMatrix.needsUpdate = true;
  root.add(mlPierInst);

  // Illuminated Metro Station canopies
  const stGlowMat = track(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  for (const st of ml.stations) {
    const sg = new THREE.Group();
    sg.position.set(st.x, mlY + 0.1, st.z);
    sg.rotation.y = st.rotY;
    const plat = new THREE.Mesh(track(new THREE.BoxGeometry(22, 0.5, 7.6)), mlBeamMat);
    plat.position.y = -0.15;
    sg.add(plat);
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(21, 0.35, 8.2)), hubSteelMat);
    roof.position.y = 4.0;
    sg.add(roof);
    const strip = new THREE.Mesh(track(new THREE.BoxGeometry(20, 0.22, 0.3)), stGlowMat);
    strip.position.set(0, 3.7, 3.9);
    sg.add(strip);
    const strip2 = strip.clone();
    strip2.position.z = -3.9;
    sg.add(strip2);
    root.add(sg);
  }

  // Animated 4-car sleek metro train gliding around the loop
  const metroCarMat = track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.48, roughness: 0.26 }));
  const metroWinMat = track(new THREE.MeshBasicMaterial({ color: 0xffe09c }));
  const metroStripeMat = track(new THREE.MeshBasicMaterial({ color: 0x0284c7 }));
  const metroCars: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const mg = new THREE.Group();
    const mBody = new THREE.Mesh(track(new THREE.BoxGeometry(2.85, 2.75, 11.4)), metroCarMat);
    mBody.position.y = 1.6;
    mg.add(mBody);
    const mStripe = new THREE.Mesh(track(new THREE.BoxGeometry(2.92, 0.35, 11.46)), metroStripeMat);
    mStripe.position.y = 0.72;
    mg.add(mStripe);
    const mWin = new THREE.Mesh(track(new THREE.BoxGeometry(2.9, 0.92, 10.2)), metroWinMat);
    mWin.position.y = 1.95;
    mg.add(mWin);
    root.add(mg);
    metroCars.push(mg);
  }
  const mlPerimeter = mlHalf * 8;
  const sampleMetroPose = (dist: number) => {
    const d = ((dist % mlPerimeter) + mlPerimeter) % mlPerimeter;
    const segLen = mlHalf * 2;
    if (d < segLen) return { x: -mlHalf + d, z: -mlHalf, rotY: -Math.PI * 0.5 };
    if (d < segLen * 2) return { x: mlHalf, z: -mlHalf + (d - segLen), rotY: Math.PI };
    if (d < segLen * 3) return { x: mlHalf - (d - segLen * 2), z: mlHalf, rotY: Math.PI * 0.5 };
    return { x: -mlHalf, z: mlHalf - (d - segLen * 3), rotY: 0 };
  };

  // 9K. Flocking Coastal Seabirds / Gulls gliding over Miami Beach, Central Park & Harbor
  const birdMat = track(new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide }));
  const wingGeo = track(new THREE.BoxGeometry(1.15, 0.08, 0.34));
  const birds: { group: THREE.Group; lWing: THREE.Mesh; rWing: THREE.Mesh; cx: number; cz: number; rad: number; alt: number; spd: number; phase: number }[] = [];
  for (let i = 0; i < 14; i++) {
    const bg = new THREE.Group();
    const lWing = new THREE.Mesh(wingGeo, birdMat);
    lWing.position.x = -0.52;
    bg.add(lWing);
    const rWing = new THREE.Mesh(wingGeo, birdMat);
    rWing.position.x = 0.52;
    bg.add(rWing);
    root.add(bg);
    const overBeach = i < 7;
    const overPark = i >= 7 && i < 11;
    birds.push({
      group: bg,
      lWing,
      rWing,
      cx: overBeach ? world.beach.minX + 75 : overPark ? -60 : 120,
      cz: overBeach ? (i - 3) * 58 : overPark ? -80 : -620,
      rad: overBeach ? 48 + (i % 3) * 20 : overPark ? 36 + (i % 2) * 16 : 75 + (i % 3) * 22,
      alt: overBeach ? 24 + (i % 4) * 5 : overPark ? 30 + (i % 3) * 6 : 46 + (i % 3) * 8,
      spd: 0.28 + (i % 4) * 0.08,
      phase: i * 1.37,
    });
  }

  // 9L. Distant Commercial Airliner crossing high skyline with blinking wing strobes
  const planeGroup = new THREE.Group();
  const plFus = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 1.8, 16)), track(new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })));
  planeGroup.add(plFus);
  const plWing = new THREE.Mesh(track(new THREE.BoxGeometry(18, 0.25, 3.2)), track(new THREE.MeshBasicMaterial({ color: 0xcbd5e1 })));
  plWing.position.set(0, 0.2, 0.6);
  planeGroup.add(plWing);
  const plTail = new THREE.Mesh(track(new THREE.BoxGeometry(0.35, 3.4, 2.8)), track(new THREE.MeshBasicMaterial({ color: 0x3b82f6 })));
  plTail.position.set(0, 1.8, 6.8);
  planeGroup.add(plTail);
  const plStrobe = new THREE.Mesh(track(new THREE.SphereGeometry(0.55, 6, 6)), track(new THREE.MeshBasicMaterial({ color: 0xff4444 })));
  plStrobe.position.set(9.0, 0.25, 0.6);
  planeGroup.add(plStrobe);
  const plStrobeL = new THREE.Mesh(track(new THREE.SphereGeometry(0.55, 6, 6)), track(new THREE.MeshBasicMaterial({ color: 0x22c55e })));
  plStrobeL.position.set(-9.0, 0.25, 0.6);
  planeGroup.add(plStrobeL);
  root.add(planeGroup);

  // 9M. Sweeping Downtown Rooftop Searchlights (active at night, sunset, and rain)
  const searchlightMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.11,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const searchGeo = track(new THREE.ConeGeometry(16, 175, 12, 1, true));
  searchGeo.translate(0, 87.5, 0);
  const searchlights: THREE.Mesh[] = [];
  for (const [sx, sy, sz] of [
    [-75, 86, 62],
    [88, 92, 58],
    [70, 74, -195],
  ]) {
    const sl = new THREE.Mesh(searchGeo, searchlightMat);
    sl.position.set(sx, sy, sz);
    root.add(sl);
    searchlights.push(sl);
  }

  const tColor = new THREE.Color();
  const brakeOnColor = new THREE.Color(0xff2828);
  const brakeOffColor = new THREE.Color(0x6e1010);

  // 9N. Iconic GTA V-style Ocean Pier & Illuminated Rotating Ferris Wheel (off Miami Beach!)
  const pr = world.pier;
  const pierLen = pr.endX - pr.startX;
  const pierMidX = (pr.startX + pr.endX) * 0.5;
  const pierWoodMat = track(new THREE.MeshStandardMaterial({ color: 0xa68966, roughness: 0.88 }));
  const pierLampMat = track(new THREE.MeshBasicMaterial({ color: 0xffd073 }));
  const pierDeck = new THREE.Mesh(track(new THREE.BoxGeometry(pierLen, 0.85, pr.halfWidth * 2)), pierWoodMat);
  pierDeck.position.set(pierMidX, 1.2, pr.centerZ);
  pierDeck.receiveShadow = true;
  root.add(pierDeck);
  for (let px = pr.startX + 10; px <= pr.endX - 6; px += 18) {
    for (const sz of [-pr.halfWidth + 1.2, pr.halfWidth - 1.2]) {
      const piling = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.52, 6.2, 8)), pierWoodMat);
      piling.position.set(px, -1.6, pr.centerZ + sz);
      root.add(piling);
      const railPost = new THREE.Mesh(track(new THREE.CylinderGeometry(0.1, 0.12, 3.2, 6)), poleMat);
      railPost.position.set(px, 3.0, pr.centerZ + sz);
      root.add(railPost);
      const lamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.28, 7, 6)), pierLampMat);
      lamp.position.set(px, 4.7, pr.centerZ + sz);
      root.add(lamp);
    }
  }
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(pr.wheelX, 19.5, pr.wheelZ);
  const wheelSupportMat = track(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.5, roughness: 0.35 }));
  const wheelNeonMat = track(new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
  const wheelPinkMat = track(new THREE.MeshBasicMaterial({ color: 0xfb7185 }));
  for (const sx of [-1, 1]) {
    const legA = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 24, 0.9)), wheelSupportMat);
    legA.position.set(pr.wheelX + sx * 4.2, 9.8, pr.wheelZ - 4.5);
    legA.rotation.x = 0.28;
    root.add(legA);
    const legB = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 24, 0.9)), wheelSupportMat);
    legB.position.set(pr.wheelX + sx * 4.2, 9.8, pr.wheelZ + 4.5);
    legB.rotation.x = -0.28;
    root.add(legB);
  }
  const rimOuter = new THREE.Mesh(track(new THREE.TorusGeometry(13.5, 0.55, 8, 28)), wheelNeonMat);
  rimOuter.rotation.y = Math.PI / 2;
  wheelPivot.add(rimOuter);
  const rimInner = new THREE.Mesh(track(new THREE.TorusGeometry(9.2, 0.35, 8, 24)), wheelPinkMat);
  rimInner.rotation.y = Math.PI / 2;
  wheelPivot.add(rimInner);
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const spoke = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 27, 0.28)), wheelSupportMat);
    spoke.rotation.x = ang;
    wheelPivot.add(spoke);
    const gondola = new THREE.Mesh(track(new THREE.BoxGeometry(2.2, 1.7, 1.8)), i % 2 === 0 ? wheelPinkMat : wheelNeonMat);
    gondola.position.set(0, Math.sin(ang) * 13.5, Math.cos(ang) * 13.5);
    wheelPivot.add(gondola);
  }
  root.add(wheelPivot);

  // 9O. Iconic Vinewood-style "DISTRICT 04" hilltop landmark sign overlooking the city!
  const vwCanvas = document.createElement('canvas');
  vwCanvas.width = 512;
  vwCanvas.height = 128;
  const vwCtx = vwCanvas.getContext('2d')!;
  vwCtx.clearRect(0, 0, 512, 128);
  vwCtx.font = 'bold 74px sans-serif';
  vwCtx.textAlign = 'center';
  vwCtx.textBaseline = 'middle';
  vwCtx.lineWidth = 8;
  vwCtx.strokeStyle = 'rgba(15, 23, 42, 0.6)';
  vwCtx.strokeText('DISTRICT 04', 256, 68);
  vwCtx.fillStyle = '#f8fafc';
  vwCtx.fillText('DISTRICT 04', 256, 68);
  const vwTex = track(new THREE.CanvasTexture(vwCanvas));
  vwTex.colorSpace = THREE.SRGBColorSpace;
  const vwSignX = world.westHill.maxX - 96;
  const vwSignZ = -135;
  const vwSignY = sampleGroundHeight(vwSignX, vwSignZ);
  const vwBoard = new THREE.Mesh(
    track(new THREE.PlaneGeometry(78, 19)),
    track(new THREE.MeshBasicMaterial({ map: vwTex, transparent: true, side: THREE.DoubleSide }))
  );
  vwBoard.position.set(vwSignX, vwSignY + 13.5, vwSignZ);
  vwBoard.rotation.y = Math.PI * 0.5;
  root.add(vwBoard);
  for (const dz of [-30, -10, 10, 30]) {
    const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.9, 10, 0.9)), wheelSupportMat);
    post.position.set(vwSignX, vwSignY + 4.5, vwSignZ + dz);
    root.add(post);
  }

  // Sweep rooftop searchlights smoothly across the night sky
  const updateLivingCity = (elapsed: number, traffic: TrafficCar[]) => {
    wheelPivot.rotation.x = elapsed * 0.24;
    // Cycle intersection traffic signals synced 1:1 with getTrafficLightState() in traffic.ts
    if (sigRedInst && sigAmbInst && sigGrnInst) {
      for (let i = 0; i < sigCount; i++) {
        const sig = world.trafficSignals[i];
        const state = getTrafficLightState(elapsed, sig.crossIdx, sig.axis);
        const isGrn = state === 'green';
        const isAmb = state === 'amber';
        const isRed = state === 'red';
        const cosR = Math.cos(sig.rotationY);
        const sinR = Math.sin(sig.rotationY);
        const bx = sig.x + cosR * 4.0;
        const bz = sig.z - sinR * 4.0;

        dummy.rotation.set(0, 0, 0);
        for (let side = 0; side < 2; side++) {
          const zOff = side === 0 ? 0.21 : -0.21;
          const idx = i * 2 + side;
          dummy.position.set(bx, 6.14, bz + zOff);
          dummy.scale.setScalar(isRed ? 1.05 : 0.2);
          dummy.updateMatrix();
          sigRedInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(bx, 5.7, bz + zOff);
          dummy.scale.setScalar(isAmb ? 1.05 : 0.2);
          dummy.updateMatrix();
          sigAmbInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(bx, 5.26, bz + zOff);
          dummy.scale.setScalar(isGrn ? 1.05 : 0.2);
          dummy.updateMatrix();
          sigGrnInst.setMatrixAt(idx, dummy.matrix);
        }
      }
      sigRedInst.instanceMatrix.needsUpdate = true;
      sigAmbInst.instanceMatrix.needsUpdate = true;
      sigGrnInst.instanceMatrix.needsUpdate = true;
    }

    // Pulse crane aviation warning lights
    const cranePulse = 0.65 + 0.55 * Math.sin(elapsed * 2.8);
    for (let i = 0; i < craneBeacons.length; i++) {
      craneBeacons[i].scale.setScalar(cranePulse);
    }

    // Glide harbor boats slowly around the outer bay
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i];
      const ang = b.angle + elapsed * b.speed;
      b.group.position.set(Math.cos(ang) * b.radius, -2.0, Math.sin(ang) * b.radius);
      b.group.rotation.y = -ang;
    }

    // Patrol helicopter circling above Downtown Skyline
    const hAng = elapsed * 0.14;
    heliGroup.position.set(Math.cos(hAng) * 240, 148 + Math.sin(elapsed * 0.5) * 6, Math.sin(hAng) * 210);
    heliGroup.rotation.y = -hAng + Math.PI;
    heliRotor.rotation.y = elapsed * 24;
    heliStrobe.visible = Math.sin(elapsed * 8.5) > 0.25;

    // Animated elevated 4-car Metro Train gliding around the inner 160m avenue loop
    const trainSpeed = 24;
    const trainHeadDist = elapsed * trainSpeed;
    for (let i = 0; i < metroCars.length; i++) {
      const pose = sampleMetroPose(trainHeadDist - i * 12.2);
      metroCars[i].position.set(pose.x, mlY + 0.15, pose.z);
      metroCars[i].rotation.y = pose.rotY;
    }

    // Flocking wing-flapping seabirds over beach, park & harbor
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const a = elapsed * b.spd + b.phase;
      const bx = b.cx + Math.cos(a) * b.rad;
      const bz = b.cz + Math.sin(a) * b.rad;
      b.group.position.set(bx, b.alt + Math.sin(elapsed * 1.4 + b.phase) * 1.8, bz);
      b.group.rotation.y = -a;
      const flap = Math.sin(elapsed * 7.5 + b.phase * 2.1) * 0.42;
      b.lWing.rotation.z = flap;
      b.rWing.rotation.z = -flap;
    }

    // Distant commercial airliner cruising slowly across high sky
    const plX = -1400 + ((elapsed * 32) % 2800);
    planeGroup.position.set(plX, 265, -520 + Math.sin(elapsed * 0.05) * 45);
    planeGroup.rotation.y = -Math.PI * 0.5;
    const strobeOn = Math.sin(elapsed * 6.0) > 0.4;
    plStrobe.visible = strobeOn;
    plStrobeL.visible = strobeOn;

    // Sweep rooftop searchlights smoothly across the night sky
    for (let i = 0; i < searchlights.length; i++) {
      const sl = searchlights[i];
      sl.rotation.z = Math.sin(elapsed * 0.38 + i * 2.1) * 0.42;
      sl.rotation.x = Math.cos(elapsed * 0.27 + i * 1.7) * 0.36;
    }

    // Update sculpted live traffic instances (real body profile, sloped glass, spinning wheels, suspension pitch & roll!)
    const n = Math.min(MAX_TRAFFIC, traffic.length);
    for (let i = 0; i < MAX_TRAFFIC; i++) {
      if (i >= n) {
        dummy.position.set(0, -100, 0);
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        trafBodyInst.setMatrixAt(i, dummy.matrix);
        trafCabInst.setMatrixAt(i, dummy.matrix);
        trafBumperInst.setMatrixAt(i, dummy.matrix);
        trafPoolInst.setMatrixAt(i, dummy.matrix);
        trafSignInst.setMatrixAt(i, dummy.matrix);
        for (let w = 0; w < 4; w++) {
          trafWheelInst.setMatrixAt(i * 4 + w, dummy.matrix);
          trafRimInst.setMatrixAt(i * 4 + w, dummy.matrix);
        }
        trafHeadInst.setMatrixAt(i * 2, dummy.matrix);
        trafHeadInst.setMatrixAt(i * 2 + 1, dummy.matrix);
        trafTailInst.setMatrixAt(i * 2, dummy.matrix);
        trafTailInst.setMatrixAt(i * 2 + 1, dummy.matrix);
        continue;
      }

      const c = traffic[i];
      const sinH = Math.sin(c.heading);
      const cosH = Math.cos(c.heading);
      const fwdX = -sinH;
      const fwdZ = -cosH;
      const rightX = cosH;
      const rightZ = -sinH;

      const isVan = c.archetype === 'van';
      const isCoupe = c.archetype === 'coupe';
      const isTaxi = c.archetype === 'taxi';
      const isBus = c.archetype === 'bus';

      // Sculpted chassis with live brake-dive pitch & impact roll
      const bodyH = isBus ? c.height * 0.88 : isVan ? c.height * 0.78 : isCoupe ? c.height * 0.68 : c.height * 0.7;
      dummy.position.set(c.x, 0.22, c.z);
      dummy.rotation.set(c.pitch, c.heading, c.roll, 'YXZ');
      dummy.scale.set(c.width, bodyH, c.length);
      dummy.updateMatrix();
      trafBodyInst.setMatrixAt(i, dummy.matrix);
      tColor.setHex(c.colorHex);
      trafBodyInst.setColorAt(i, tColor);

      // Sloped tinted windshield & cabin greenhouse
      dummy.position.set(
        c.x - fwdX * (isBus ? 0.0 : isCoupe ? 0.24 : 0.08),
        0.22 + bodyH * (isBus ? 0.66 : 0.72),
        c.z - fwdZ * (isBus ? 0.0 : isCoupe ? 0.24 : 0.08)
      );
      dummy.scale.set(
        isBus ? c.width * 0.96 : c.width * 0.84,
        isBus ? 1.15 : isVan ? 1.02 : isCoupe ? 0.86 : 0.96,
        isBus ? c.length * 1.48 : isVan ? c.length * 1.12 : c.length * 0.92
      );
      dummy.updateMatrix();
      trafCabInst.setMatrixAt(i, dummy.matrix);

      // Dark lower bumper / side skirts trim
      dummy.position.set(c.x, 0.26, c.z);
      dummy.scale.set(c.width, 1.0, c.length);
      dummy.updateMatrix();
      trafBumperInst.setMatrixAt(i, dummy.matrix);

      // 4 spinning wheels & rims with front-wheel lane-recovery steering
      const axZ = c.length * (isBus ? 0.34 : 0.3);
      const trX = c.width * 0.47;
      for (let w = 0; w < 4; w++) {
        const sx = w % 2 === 0 ? -trX : trX;
        const sz = w < 2 ? axZ : -axZ;
        const steer = w < 2 ? c.steerAngle : 0;
        dummy.position.set(c.x + fwdX * sz + rightX * sx, 0.34, c.z + fwdZ * sz + rightZ * sx);
        dummy.rotation.set(-c.wheelSpin, c.heading + steer, 0, 'YXZ');
        dummy.scale.setScalar(isBus ? 1.25 : 1.0);
        dummy.updateMatrix();
        trafWheelInst.setMatrixAt(i * 4 + w, dummy.matrix);
        trafRimInst.setMatrixAt(i * 4 + w, dummy.matrix);
      }

      // Illuminated taxi roof sign / bus glowing front headsign
      dummy.rotation.set(c.pitch, c.heading, c.roll, 'YXZ');
      if (isTaxi) {
        dummy.position.set(c.x, 0.22 + bodyH + 0.56, c.z);
        dummy.scale.set(1, 1, 1);
      } else if (isBus) {
        dummy.position.set(c.x + fwdX * (c.length * 0.49), 0.22 + c.height * 0.84, c.z + fwdZ * (c.length * 0.49));
        dummy.scale.set(2.1, 1.35, 0.4);
      } else {
        dummy.position.set(0, -100, 0);
        dummy.scale.setScalar(0);
      }
      dummy.updateMatrix();
      trafSignInst.setMatrixAt(i, dummy.matrix);

      // Ground headlight wash cone (toggled off in clear daylight)
      dummy.rotation.set(0, c.heading, 0);
      if (trafficHeadlightsOn) {
        dummy.position.set(c.x + fwdX * (isBus ? 10.2 : 7.8), 0.045, c.z + fwdZ * (isBus ? 10.2 : 7.8));
        dummy.scale.set(isBus ? 1.3 : 1, 1, isBus ? 1.2 : 1);
      } else {
        dummy.position.set(0, -100, 0);
        dummy.scale.setScalar(0);
      }
      dummy.updateMatrix();
      trafPoolInst.setMatrixAt(i, dummy.matrix);

      // Twin headlights & dynamic braking taillights
      const hlY = isBus ? 0.72 : isVan ? 0.68 : 0.56;
      const tlY = isBus ? 0.86 : isVan ? 0.78 : 0.64;
      const tlColor = c.isBraking ? brakeOnColor : brakeOffColor;
      const tlScale = c.isBraking ? 1.38 : 0.95;

      for (let s = 0; s < 2; s++) {
        const side = (s === 0 ? -1 : 1) * (c.width * 0.33);
        dummy.position.set(
          c.x + fwdX * (c.length * 0.51) + rightX * side,
          hlY,
          c.z + fwdZ * (c.length * 0.51) + rightZ * side
        );
        dummy.scale.setScalar(trafficHeadlightsOn ? 1 : 0.75);
        dummy.updateMatrix();
        trafHeadInst.setMatrixAt(i * 2 + s, dummy.matrix);

        dummy.position.set(
          c.x - fwdX * (c.length * 0.51) + rightX * side,
          tlY,
          c.z - fwdZ * (c.length * 0.51) + rightZ * side
        );
        dummy.scale.setScalar(tlScale);
        dummy.updateMatrix();
        trafTailInst.setMatrixAt(i * 2 + s, dummy.matrix);
        trafTailInst.setColorAt(i * 2 + s, tlColor);
      }
    }

    trafBodyInst.instanceMatrix.needsUpdate = true;
    if (trafBodyInst.instanceColor) trafBodyInst.instanceColor.needsUpdate = true;
    trafCabInst.instanceMatrix.needsUpdate = true;
    trafBumperInst.instanceMatrix.needsUpdate = true;
    trafWheelInst.instanceMatrix.needsUpdate = true;
    trafRimInst.instanceMatrix.needsUpdate = true;
    trafSignInst.instanceMatrix.needsUpdate = true;
    trafHeadInst.instanceMatrix.needsUpdate = true;
    trafTailInst.instanceMatrix.needsUpdate = true;
    if (trafTailInst.instanceColor) trafTailInst.instanceColor.needsUpdate = true;
    trafPoolInst.instanceMatrix.needsUpdate = true;
  };

  // =========================================================================
  // 10. LIGHTWEIGHT RAIN STREAK SYSTEM (single InstancedMesh, Intel UHD safe)
  // =========================================================================
  const RAIN_COUNT = 420;
  const rainGeo = track(new THREE.BoxGeometry(0.04, 3.4, 0.04));
  const rainMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xbcd8ff,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const rainInst = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT);
  rainInst.frustumCulled = false;
  rainInst.visible = false;
  const rainDrops: { ox: number; oy: number; oz: number; speed: number }[] = [];
  for (let i = 0; i < RAIN_COUNT; i++) {
    rainDrops.push({
      ox: (Math.random() - 0.5) * 90,
      oy: Math.random() * 42,
      oz: (Math.random() - 0.5) * 90,
      speed: 38 + Math.random() * 14,
    });
  }
  root.add(rainInst);

  const updateRain = (dt: number, centerX: number, centerZ: number, enabled: boolean) => {
    rainInst.visible = enabled;
    if (!enabled) return;
    dummy.rotation.set(0.08, 0, 0.05);
    dummy.scale.set(1, 1, 1);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const r = rainDrops[i];
      r.oy -= r.speed * dt;
      if (r.oy < 0) {
        r.oy += 42;
      }
      dummy.position.set(centerX + r.ox, r.oy, centerZ + r.oz);
      dummy.updateMatrix();
      rainInst.setMatrixAt(i, dummy.matrix);
    }
    rainInst.instanceMatrix.needsUpdate = true;
  };

  // =========================================================================
  // 11. REALISTIC PROPORTIONED HUMAN PEDESTRIANS (matching player silhouette!)
  // =========================================================================
  interface NpcVisual {
    root: THREE.Group;
    body: THREE.Group;
    leftLeg: THREE.Group;
    rightLeg: THREE.Group;
    leftArm: THREE.Group;
    rightArm: THREE.Group;
  }
  const npcVisuals = new Map<number, NpcVisual>();
  const npcHipGeo = track(new THREE.CylinderGeometry(0.18, 0.17, 0.16, 8));
  const npcTorsoGeo = track(new THREE.CylinderGeometry(0.22, 0.17, 0.54, 8));
  const npcNeckGeo = track(new THREE.CylinderGeometry(0.06, 0.07, 0.11, 7));
  const npcHeadGeo = track(new THREE.SphereGeometry(0.165, 9, 7));
  const npcHairGeo = track(new THREE.SphereGeometry(0.176, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.56));
  const npcLegGeo = track(new THREE.CylinderGeometry(0.088, 0.072, 0.72, 7));
  const npcShoeGeo = track(new THREE.CapsuleGeometry(0.062, 0.1, 3, 5));
  const npcArmGeo = track(new THREE.CylinderGeometry(0.064, 0.052, 0.54, 7));
  const npcHandGeo = track(new THREE.SphereGeometry(0.048, 6, 5));
  const npcShadowGeo = track(new THREE.CircleGeometry(0.42, 10));
  npcShadowGeo.rotateX(-Math.PI / 2);
  const npcShadowMat = track(
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false })
  );
  const npcShoeMat = track(new THREE.MeshLambertMaterial({ color: 0xeef2f7 }));

  const ensureNpcVisual = (npc: PedestrianNpc): NpcVisual => {
    const existing = npcVisuals.get(npc.id);
    if (existing) return existing;

    const g = new THREE.Group();
    const body = new THREE.Group();
    g.add(body);

    const shadow = new THREE.Mesh(npcShadowGeo, npcShadowMat);
    shadow.position.y = 0.02;
    g.add(shadow);

    const jacketMat = track(new THREE.MeshLambertMaterial({ color: npc.jacketHex }));
    const pantsMat = track(new THREE.MeshLambertMaterial({ color: npc.pantsHex }));
    const skinMat = track(new THREE.MeshLambertMaterial({ color: npc.skinHex }));
    const hairMat = track(new THREE.MeshLambertMaterial({ color: npc.id % 3 === 0 ? 0x1b1512 : npc.id % 3 === 1 ? 0x4a3122 : 0x6b4e31 }));

    const hips = new THREE.Mesh(npcHipGeo, pantsMat);
    hips.position.y = 0.86;
    body.add(hips);

    const torso = new THREE.Mesh(npcTorsoGeo, jacketMat);
    torso.scale.set(1.05, 1.0, 0.68);
    torso.position.y = 1.18;
    body.add(torso);

    const neck = new THREE.Mesh(npcNeckGeo, skinMat);
    neck.position.y = 1.51;
    body.add(neck);

    const head = new THREE.Mesh(npcHeadGeo, skinMat);
    head.scale.set(0.92, 1.06, 0.96);
    head.position.y = 1.66;
    body.add(head);

    const hair = new THREE.Mesh(npcHairGeo, hairMat);
    hair.scale.set(0.94, 1.02, 1.0);
    hair.position.set(0, 1.7, 0.012);
    hair.rotation.x = 0.18;
    body.add(hair);

    const makeLeg = (sx: number) => {
      const lg = new THREE.Group();
      lg.position.set(sx, 0.82, 0);
      const leg = new THREE.Mesh(npcLegGeo, pantsMat);
      leg.position.y = -0.36;
      lg.add(leg);
      const shoe = new THREE.Mesh(npcShoeGeo, npcShoeMat);
      shoe.rotation.x = Math.PI / 2;
      shoe.position.set(0, -0.74, -0.045);
      lg.add(shoe);
      body.add(lg);
      return lg;
    };
    const leftLeg = makeLeg(-0.11);
    const rightLeg = makeLeg(0.11);

    const makeArm = (sx: number) => {
      const ag = new THREE.Group();
      ag.position.set(sx, 1.4, 0);
      const arm = new THREE.Mesh(npcArmGeo, jacketMat);
      arm.position.y = -0.27;
      ag.add(arm);
      const hand = new THREE.Mesh(npcHandGeo, skinMat);
      hand.position.y = -0.55;
      ag.add(hand);
      body.add(ag);
      return ag;
    };
    const leftArm = makeArm(-0.23);
    const rightArm = makeArm(0.23);

    if (npc.hasBag) {
      const bag = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.28, 0.36, 0.14)),
        track(new THREE.MeshLambertMaterial({ color: npc.id % 2 === 0 ? 0x292524 : 0x334155 }))
      );
      bag.position.set(0, 1.18, 0.18);
      body.add(bag);
    }

    g.scale.setScalar(npc.heightScale);
    root.add(g);
    const vis: NpcVisual = { root: g, body, leftLeg, rightLeg, leftArm, rightArm };
    npcVisuals.set(npc.id, vis);
    return vis;
  };

  const updatePedestrians = (npcs: PedestrianNpc[], elapsed: number) => {
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      const vis = ensureNpcVisual(npc);
      vis.root.position.set(npc.x, npc.groundY, npc.z);
      vis.root.rotation.y = npc.heading;

      const isDodging = npc.dodgeOffset > 0.25;
      const isPaused = npc.pausedTimer > 0 && !isDodging;
      const phase = isDodging ? elapsed * 16 + npc.walkPhase : npc.walkPhase;
      const stride = isDodging ? Math.sin(phase) * 0.62 : Math.sin(phase) * 0.44;
      const isMoving = !isPaused;
      vis.leftLeg.rotation.x = isMoving ? stride : 0;
      vis.rightLeg.rotation.x = isMoving ? -stride : 0;
      vis.leftArm.rotation.x = isMoving ? -stride * 0.78 : Math.sin(elapsed * 2 + npc.id) * 0.03;
      vis.rightArm.rotation.x = isMoving ? stride * 0.78 : -Math.sin(elapsed * 2 + npc.id) * 0.03;
      vis.leftArm.rotation.z = 0.07;
      vis.rightArm.rotation.z = -0.07;
      vis.body.position.y = isMoving ? Math.abs(Math.sin(phase)) * (isDodging ? 0.05 : 0.03) : 0;
      vis.body.rotation.x = isDodging ? 0.12 : isMoving ? 0.04 : 0;
    }
  };

  // =========================================================================
  // 11B. CENTRAL CITY PARK (2 adjacent blocks: pond, fountains, paths, benches, lanterns, bushes)
  // =========================================================================
  const parkTurfMat = track(
    new THREE.MeshLambertMaterial({ color: 0x3b7a42 })
  );
  const parkPathMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd0c8b8, roughness: 0.88, metalness: 0.02 })
  );
  const parkStoneMat = track(
    new THREE.MeshStandardMaterial({ color: 0xbcb8ad, roughness: 0.82 })
  );
  const pondWaterMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1ca4bd,
      roughness: 0.14,
      metalness: 0.35,
      envMapIntensity: 1.4,
    })
  );
  const benchWoodMat = track(new THREE.MeshLambertMaterial({ color: 0x7c4a26 }));
  const bushMat = track(new THREE.MeshLambertMaterial({ color: 0x2d6a36 }));
  const lanternGlowMat = track(new THREE.MeshBasicMaterial({ color: 0xffd073 }));

  const pk = world.park;
  for (const pb of pk.blocks) {
    const turf = new THREE.Mesh(
      track(new THREE.BoxGeometry(pb.maxX - pb.minX, 0.12, pb.maxZ - pb.minZ)),
      parkTurfMat
    );
    turf.position.set(pb.cx, 0.20, pb.cz);
    turf.receiveShadow = true;
    root.add(turf);
  }

  for (const pp of pk.paths) {
    const path = new THREE.Mesh(
      track(new THREE.BoxGeometry(pp.w, 0.05, pp.d)),
      parkPathMat
    );
    path.position.set(pp.x, 0.26, pp.z);
    path.rotation.y = pp.rotY;
    path.receiveShadow = true;
    root.add(path);
  }

  // West park duck pond + stone rim + tiered fountain + animated spray plume
  const pondRim = new THREE.Mesh(
    track(new THREE.RingGeometry(pk.pond.radius - 0.5, pk.pond.radius + 1.4, 32)),
    parkStoneMat
  );
  pondRim.rotation.x = -Math.PI / 2;
  pondRim.position.set(pk.pond.x, 0.31, pk.pond.z);
  root.add(pondRim);

  const pondWater = new THREE.Mesh(
    track(new THREE.CircleGeometry(pk.pond.radius, 32)),
    pondWaterMat
  );
  pondWater.rotation.x = -Math.PI / 2;
  pondWater.position.set(pk.pond.x, 0.295, pk.pond.z);
  root.add(pondWater);

  // Tiered fountain inside pond & east plaza
  const fountainSprays: THREE.Mesh[] = [];
  const sprayMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xdff8ff,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  for (const fpos of [pk.pond, pk.plaza]) {
    const basin = new THREE.Mesh(
      track(new THREE.CylinderGeometry(3.8, 4.2, 1.0, 16)),
      parkStoneMat
    );
    basin.position.set(fpos.x, 0.72, fpos.z);
    basin.castShadow = true;
    basin.receiveShadow = true;
    root.add(basin);

    const fWater = new THREE.Mesh(
      track(new THREE.CircleGeometry(3.3, 16)),
      pondWaterMat
    );
    fWater.rotation.x = -Math.PI / 2;
    fWater.position.set(fpos.x, 1.24, fpos.z);
    root.add(fWater);

    const col = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.55, 0.85, 2.2, 10)),
      parkStoneMat
    );
    col.position.set(fpos.x, 1.9, fpos.z);
    root.add(col);

    const topBowl = new THREE.Mesh(
      track(new THREE.CylinderGeometry(1.7, 0.9, 0.45, 12)),
      parkStoneMat
    );
    topBowl.position.set(fpos.x, 2.75, fpos.z);
    root.add(topBowl);

    const spray = new THREE.Mesh(
      track(new THREE.ConeGeometry(0.95, 2.8, 10, 1, true)),
      sprayMat
    );
    spray.position.set(fpos.x, 4.1, fpos.z);
    spray.rotation.x = Math.PI;
    fountainSprays.push(spray);
    root.add(spray);
  }

  // East park circular stone plaza apron
  const plazaDisc = new THREE.Mesh(
    track(new THREE.CircleGeometry(pk.plaza.radius, 28)),
    parkPathMat
  );
  plazaDisc.rotation.x = -Math.PI / 2;
  plazaDisc.position.set(pk.plaza.x, 0.275, pk.plaza.z);
  plazaDisc.receiveShadow = true;
  root.add(plazaDisc);

  // Instanced park benches
  if (pk.benches.length > 0) {
    const bSeatGeo = track(new THREE.BoxGeometry(2.4, 0.16, 0.65));
    const bBackGeo = track(new THREE.BoxGeometry(2.4, 0.52, 0.12));
    const bSeatInst = new THREE.InstancedMesh(bSeatGeo, benchWoodMat, pk.benches.length);
    const bBackInst = new THREE.InstancedMesh(bBackGeo, benchWoodMat, pk.benches.length);
    pk.benches.forEach((bn, i) => {
      dummy.position.set(bn.x, 0.68, bn.z);
      dummy.rotation.set(0, bn.rotationY, 0);
      dummy.scale.setScalar(bn.scale);
      dummy.updateMatrix();
      bSeatInst.setMatrixAt(i, dummy.matrix);

      const sinR = Math.sin(bn.rotationY);
      const cosR = Math.cos(bn.rotationY);
      dummy.position.set(bn.x - sinR * 0.26, 0.98, bn.z - cosR * 0.26);
      dummy.updateMatrix();
      bBackInst.setMatrixAt(i, dummy.matrix);
    });
    bSeatInst.instanceMatrix.needsUpdate = true;
    bBackInst.instanceMatrix.needsUpdate = true;
    root.add(bSeatInst, bBackInst);
  }

  // Instanced warm park path lanterns
  if (pk.lanterns.length > 0) {
    const lPoleGeo = track(new THREE.CylinderGeometry(0.08, 0.11, 3.0, 6));
    const lGlobeGeo = track(new THREE.SphereGeometry(0.24, 8, 6));
    const lPoleInst = new THREE.InstancedMesh(lPoleGeo, poleMat, pk.lanterns.length);
    const lGlobeInst = new THREE.InstancedMesh(lGlobeGeo, lanternGlowMat, pk.lanterns.length);
    pk.lanterns.forEach((lt, i) => {
      dummy.position.set(lt.x, 1.72, lt.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      lPoleInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lt.x, 3.3, lt.z);
      dummy.updateMatrix();
      lGlobeInst.setMatrixAt(i, dummy.matrix);
    });
    lPoleInst.instanceMatrix.needsUpdate = true;
    lGlobeInst.instanceMatrix.needsUpdate = true;
    root.add(lPoleInst, lGlobeInst);
  }

  // Instanced park bushes
  if (pk.bushes.length > 0) {
    const bushGeo = track(new THREE.DodecahedronGeometry(1.15, 0));
    bushGeo.scale(1.25, 0.72, 1.15);
    const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, pk.bushes.length);
    pk.bushes.forEach((bs, i) => {
      dummy.position.set(bs.x, 0.65 * bs.scale, bs.z);
      dummy.rotation.set(0, bs.rotationY, 0);
      dummy.scale.setScalar(bs.scale);
      dummy.updateMatrix();
      bushInst.setMatrixAt(i, dummy.matrix);
    });
    bushInst.instanceMatrix.needsUpdate = true;
    root.add(bushInst);
  }

  // =========================================================================
  // 11C. WEST COASTAL ROLLING HILLS & WINDING TOUGE DRIFT ROAD + OVERLOOK
  // =========================================================================
  const hSegX = 44;
  const hSegZ = 48;
  const hW = wh.maxX - wh.minX;
  const hD = wh.maxZ - wh.minZ;
  const hillGeo = track(new THREE.PlaneGeometry(hW, hD, hSegX, hSegZ));
  hillGeo.rotateX(-Math.PI / 2);
  const hPos = hillGeo.attributes.position as THREE.BufferAttribute;
  const hColors = new Float32Array(hPos.count * 3);
  const cTmp = new THREE.Color();
  const cGrassLow = new THREE.Color(0x4b8744);
  const cGrassHigh = new THREE.Color(0x63994d);
  const cSandRim = new THREE.Color(0xcab68b);
  const cRock = new THREE.Color(0x7d8078);

  const hillMidX = (wh.minX + wh.maxX) * 0.5;
  const hillMidZ = (wh.minZ + wh.maxZ) * 0.5;
  for (let i = 0; i < hPos.count; i++) {
    const wx = hPos.getX(i) + hillMidX;
    const wz = hPos.getZ(i) + hillMidZ;
    const hy = sampleGroundHeight(wx, wz);
    hPos.setXYZ(i, wx, hy, wz);

    const nRoad = nearestTougeSample(wx, wz).dist;
    if (hy < 0.8) {
      cTmp.copy(cSandRim);
    } else if (nRoad < TOUGE_HALF_WIDTH + 3.5) {
      cTmp.copy(cRock).lerp(cGrassLow, 0.25);
    } else if (hy > 18) {
      cTmp.copy(cGrassHigh).lerp(cRock, Math.min(0.42, (hy - 18) / 22));
    } else {
      cTmp.copy(cGrassLow).lerp(cGrassHigh, Math.min(1, hy / 18));
    }
    hColors[i * 3] = cTmp.r;
    hColors[i * 3 + 1] = cTmp.g;
    hColors[i * 3 + 2] = cTmp.b;
  }
  hillGeo.setAttribute('color', new THREE.BufferAttribute(hColors, 3));
  hillGeo.computeVertexNormals();

  const hillMat = track(
    new THREE.MeshLambertMaterial({
      vertexColors: true,
    })
  );
  const hillMesh = new THREE.Mesh(hillGeo, hillMat);
  hillMesh.receiveShadow = true;
  root.add(hillMesh);

  // Winding asphalt touge/drift road ribbon lifted slightly above terrain (zero Z-fighting!)
  const tougeVerts: number[] = [];
  const tougeIndices: number[] = [];
  const roadHW = TOUGE_HALF_WIDTH - 0.5;
  for (let i = 0; i < TOUGE_SAMPLES.length; i++) {
    const s = TOUGE_SAMPLES[i];
    // Right perpendicular vector (-tz, tx)
    const rx = -s.tz;
    const rz = s.tx;
    const lx = s.x - rx * roadHW;
    const lz = s.z - rz * roadHW;
    const rpx = s.x + rx * roadHW;
    const rpz = s.z + rz * roadHW;
    const ly = sampleGroundHeight(lx, lz) + 0.14;
    const ry = sampleGroundHeight(rpx, rpz) + 0.14;
    tougeVerts.push(lx, ly, lz, rpx, ry, rpz);
    if (i < TOUGE_SAMPLES.length - 1) {
      const b = i * 2;
      tougeIndices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  const tougeGeo = track(new THREE.BufferGeometry());
  tougeGeo.setAttribute('position', new THREE.Float32BufferAttribute(tougeVerts, 3));
  tougeGeo.setIndex(tougeIndices);
  tougeGeo.computeVertexNormals();
  const tougeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2a303a,
      roughness: 0.85,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  const tougeRoad = new THREE.Mesh(tougeGeo, tougeMat);
  tougeRoad.receiveShadow = true;
  root.add(tougeRoad);

  // Painted center dashes + low guard posts + warm lamps along the touge road
  const tDashGeo = track(new THREE.BoxGeometry(0.32, 0.04, 3.6));
  const tPostGeo = track(new THREE.BoxGeometry(0.35, 1.05, 0.35));
  const tDashCount = Math.floor(TOUGE_SAMPLES.length / 2);
  const tDashInst = new THREE.InstancedMesh(tDashGeo, dashMat, tDashCount);
  const tPostInst = new THREE.InstancedMesh(tPostGeo, poleMat, tDashCount * 2);
  let tdi = 0;
  let tpi = 0;
  for (let i = 0; i < TOUGE_SAMPLES.length; i += 2) {
    const s = TOUGE_SAMPLES[i];
    if (tdi >= tDashCount) break;
    const yaw = Math.atan2(s.tx, s.tz);
    dummy.position.set(s.x, sampleGroundHeight(s.x, s.z) + 0.19, s.z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    tDashInst.setMatrixAt(tdi++, dummy.matrix);

    const rx = -s.tz;
    const rz = s.tx;
    for (const side of [-1, 1]) {
      const gx = s.x + rx * side * (roadHW + 0.65);
      const gz = s.z + rz * side * (roadHW + 0.65);
      dummy.position.set(gx, sampleGroundHeight(gx, gz) + 0.45, gz);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      tPostInst.setMatrixAt(tpi++, dummy.matrix);
    }
  }
  tDashInst.instanceMatrix.needsUpdate = true;
  tPostInst.instanceMatrix.needsUpdate = true;
  root.add(tDashInst, tPostInst);

  // Scenic Overlook Plateau deck + curb ring + continuous steel panoramic railing overlooking skyline & bay
  const ov = wh.overlook;
  const ovDeck = new THREE.Mesh(
    track(new THREE.CylinderGeometry(ov.radius - 1.5, ov.radius + 1.5, 0.6, 32)),
    tougeMat
  );
  ovDeck.position.set(ov.x, ov.y - 0.16, ov.z);
  ovDeck.receiveShadow = true;
  root.add(ovDeck);

  // Subtle concrete perimeter curb ring around viewpoint pad
  const ovCurb = new THREE.Mesh(
    track(new THREE.RingGeometry(ov.radius - 2.6, ov.radius - 1.4, 32)),
    parkStoneMat
  );
  ovCurb.rotation.x = -Math.PI / 2;
  ovCurb.position.set(ov.x, ov.y + 0.16, ov.z);
  root.add(ovCurb);

  // Scenic overlook rim railing posts + continuous top rail bar (leave touge road approach clear)
  const ovPostGeo = track(new THREE.BoxGeometry(0.28, 1.25, 0.28));
  const ovR = ov.radius - 2.05;
  const ovSegCount = 24;
  const ovInGap = (ang: number) => ang > Math.PI * 1.32 && ang < Math.PI * 1.72;
  for (let i = 0; i < ovSegCount; i++) {
    const ang = (i / ovSegCount) * Math.PI * 2;
    if (ovInGap(ang)) continue;
    const px = ov.x + Math.cos(ang) * ovR;
    const pz = ov.z + Math.sin(ang) * ovR;
    const p = new THREE.Mesh(ovPostGeo, poleMat);
    p.position.set(px, ov.y + 0.68, pz);
    root.add(p);

    const nextI = (i + 1) % ovSegCount;
    const nextAng = (nextI / ovSegCount) * Math.PI * 2;
    if (!ovInGap(nextAng)) {
      const nx = ov.x + Math.cos(nextAng) * ovR;
      const nz = ov.z + Math.sin(nextAng) * ovR;
      const len = Math.hypot(nx - px, nz - pz);
      const midX = (px + nx) * 0.5;
      const midZ = (pz + nz) * 0.5;
      const railYaw = Math.atan2(nx - px, nz - pz);
      const topBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.12, len + 0.12)), poleMat);
      topBar.position.set(midX, ov.y + 1.26, midZ);
      topBar.rotation.y = railYaw;
      root.add(topBar);
      const midBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.07, len + 0.12)), railMetalMat);
      midBar.position.set(midX, ov.y + 0.78, midZ);
      midBar.rotation.y = railYaw;
      root.add(midBar);
    }
  }
  // Overlook warm viewpoint beacon lamps
  for (const ang of [-0.55, 0.55]) {
    const lx = ov.x + Math.cos(ang) * (ov.radius - 3.6);
    const lz = ov.z + Math.sin(ang) * (ov.radius - 3.6);
    const lPole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.14, 5.2, 6)), poleMat);
    lPole.position.set(lx, ov.y + 2.6, lz);
    root.add(lPole);
    const lGlow = new THREE.Mesh(track(new THREE.SphereGeometry(0.32, 8, 6)), lanternGlowMat);
    lGlow.position.set(lx, ov.y + 5.3, lz);
    root.add(lGlow);
  }

  // =========================================================================
  // 11D. OPEN-WORLD MISSION MARKERS (Blue Race, Red Robbery, Yellow Delivery),
  //      LIT STOREFRONT SIGN, RARE PARKED COUPE, RIVAL RACERS & POLICE CRUISERS
  // =========================================================================
  const missionMarkerMeshes: {
    kind: string;
    cylinder: THREE.Mesh;
    ring: THREE.Mesh;
    baseY: number;
  }[] = [];

  for (const mm of world.missionMarkers) {
    const baseY = sampleGroundHeight(mm.x, mm.z);
    const cylMat = track(
      new THREE.MeshBasicMaterial({
        color: mm.colorHex,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const cyl = new THREE.Mesh(
      track(new THREE.CylinderGeometry(mm.radius * 0.48, mm.radius * 0.56, 13, 20, 1, true)),
      cylMat
    );
    cyl.position.set(mm.x, baseY + 6.5, mm.z);
    root.add(cyl);

    const ringMat = track(
      new THREE.MeshBasicMaterial({
        color: mm.colorHex,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const ring = new THREE.Mesh(
      track(new THREE.RingGeometry(mm.radius * 0.42, mm.radius * 0.56, 24)),
      ringMat
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(mm.x, baseY + 0.25, mm.z);
    root.add(ring);

    missionMarkerMeshes.push({ kind: mm.kind, cylinder: cyl, ring, baseY });
  }

  // Glowing "24/7 MARKET" sign awning over the red Robbery storefront facing south avenue
  const rob = world.missionMarkers.find((m) => m.kind === 'robbery');
  if (rob) {
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 256;
    signCanvas.height = 64;
    const sctx = signCanvas.getContext('2d')!;
    sctx.fillStyle = '#7f1d1d';
    sctx.fillRect(0, 0, 256, 64);
    sctx.strokeStyle = '#fbbf24';
    sctx.lineWidth = 4;
    sctx.strokeRect(4, 4, 248, 56);
    sctx.fillStyle = '#ffffff';
    sctx.font = 'bold 28px sans-serif';
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.fillText('24/7 MARKET', 128, 34);
    const signTex = track(new THREE.CanvasTexture(signCanvas));
    signTex.colorSpace = THREE.SRGBColorSpace;
    const signBoard = new THREE.Mesh(
      track(new THREE.BoxGeometry(8.6, 2.1, 0.35)),
      track(new THREE.MeshBasicMaterial({ map: signTex }))
    );
    signBoard.position.set(rob.x, 5.2, rob.z - 4.0);
    signBoard.rotation.y = 0;
    root.add(signBoard);

    for (const sx of [-3.4, 3.4]) {
      const sPost = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 5.0, 0.24)), poleMat);
      sPost.position.set(rob.x + sx, 2.5, rob.z - 4.0);
      root.add(sPost);
    }
  }

  // Race Sprint Gate Cylinders (shown only while Street Race is active)
  const raceGateVisuals = world.raceCheckpoints.map((rc) => {
    const gy = sampleGroundHeight(rc.x, rc.z);
    const gMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const mesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(rc.radius * 0.55, rc.radius * 0.6, 18, 18, 1, true)),
      gMat
    );
    mesh.position.set(rc.x, gy + 9.0, rc.z);
    mesh.visible = false;
    root.add(mesh);
    return mesh;
  });

  // Helper to build a sculpted coupe/cruiser mesh (sloped glass, bumpers, alloy rims, rear wing on rivals!)
  const makeSimpleCar = (bodyColor: number, isPolice: boolean) => {
    const g = new THREE.Group();
    const bMat = track(
      new THREE.MeshStandardMaterial({ color: bodyColor, metalness: 0.52, roughness: 0.24, envMapIntensity: 1.25 })
    );
    const cabinMat = track(
      new THREE.MeshStandardMaterial({ color: 0x0c1728, metalness: 0.35, roughness: 0.1, envMapIntensity: 1.55 })
    );
    const wheelMat = track(new THREE.MeshLambertMaterial({ color: 0x111318 }));

    const chassis = new THREE.Mesh(sculptedHullGeo, bMat);
    chassis.scale.set(1.92, 1.0, 4.38);
    chassis.position.y = 0.2;
    chassis.castShadow = true;
    g.add(chassis);

    const roof = new THREE.Mesh(sculptedCabGeo, isPolice ? bMat : cabinMat);
    roof.scale.set(1.62, 0.94, 4.0);
    roof.position.set(0, 0.9, 0.14);
    g.add(roof);

    const bumper = new THREE.Mesh(track(new THREE.BoxGeometry(1.94, 0.18, 4.44)), wheelMat);
    bumper.position.y = 0.28;
    g.add(bumper);

    if (!isPolice) {
      const wing = new THREE.Mesh(track(new THREE.BoxGeometry(1.74, 0.08, 0.34)), bMat);
      wing.position.set(0, 1.18, 1.98);
      g.add(wing);
    }

    const headMat = track(new THREE.MeshBasicMaterial({ color: 0xfef9c3 }));
    const tailMat = track(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    for (const sx of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.16, 0.12)), headMat);
      hl.position.set(sx, 0.62, -2.18);
      g.add(hl);
      const tl = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.16, 0.12)), tailMat);
      tl.position.set(sx, 0.64, 2.18);
      g.add(tl);
    }

    const wGeo = track(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12));
    wGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-0.92, -1.3],
      [0.92, -1.3],
      [-0.92, 1.3],
      [0.92, 1.3],
    ]) {
      const w = new THREE.Mesh(wGeo, wheelMat);
      w.position.set(wx, 0.34, wz);
      g.add(w);
      const r = new THREE.Mesh(trafRimGeo, trafRimMat);
      r.position.set(wx, 0.34, wz);
      g.add(r);
    }

    let redBar: THREE.Mesh | null = null;
    let blueBar: THREE.Mesh | null = null;
    if (isPolice) {
      redBar = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.55, 0.2, 0.3)),
        track(new THREE.MeshBasicMaterial({ color: 0xff2222 }))
      );
      redBar.position.set(-0.34, 1.44, 0.15);
      g.add(redBar);
      blueBar = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.55, 0.2, 0.3)),
        track(new THREE.MeshBasicMaterial({ color: 0x2563eb }))
      );
      blueBar.position.set(0.34, 1.44, 0.15);
      g.add(blueBar);
    }

    root.add(g);
    return { group: g, bodyMat: bMat, redBar, blueBar };
  };

  // Rare parked pearl-gold coupe at yellow Chop Shop marker
  const rareCoupeRig = makeSimpleCar(0xf5c542, false);
  // 2 Aggressive AI Rival Coupes for Street Race
  const rivalRigs = [makeSimpleCar(0xef4444, false), makeSimpleCar(0xa3e635, false)];
  rivalRigs.forEach((r) => (r.group.visible = false));
  // 2 Pursuing Police Cruisers (black & white with flashing red/blue lightbars)
  const policeRigs = [makeSimpleCar(0x111827, true), makeSimpleCar(0x111827, true)];
  policeRigs.forEach((p) => (p.group.visible = false));

  const updateMissions = (
    elapsed: number,
    activeMission: 'race' | 'robbery' | 'delivery' | null,
    raceGateIndex: number,
    rareCoupeParked: boolean,
    rareCoupeX: number,
    rareCoupeZ: number,
    rareCoupeHeading: number,
    rivals: RivalRacer[],
    police: PoliceCruiser[]
  ) => {
    // Animate mission marker cylinders gently
    for (let i = 0; i < missionMarkerMeshes.length; i++) {
      const m = missionMarkerMeshes[i];
      const show =
        activeMission === null ||
        (m.kind === 'robbery' && activeMission === 'robbery');
      m.cylinder.visible = show;
      m.ring.visible = show;
      if (show) {
        const pulse = 0.92 + 0.14 * Math.sin(elapsed * 3.8 + i * 1.7);
        m.cylinder.scale.set(pulse, 1, pulse);
        m.ring.scale.setScalar(0.95 + 0.12 * Math.sin(elapsed * 4.5 + i));
      }
    }

    // Animate park fountain water plumes gently
    for (let i = 0; i < fountainSprays.length; i++) {
      const fs = fountainSprays[i];
      const bob = 0.9 + 0.2 * Math.sin(elapsed * 6.5 + i);
      fs.scale.set(1, bob, 1);
      fs.rotation.y = elapsed * 1.8;
    }

    // Active race gate beacons
    for (let i = 0; i < raceGateVisuals.length; i++) {
      const gv = raceGateVisuals[i];
      const visible = activeMission === 'race' && i === raceGateIndex;
      gv.visible = visible;
      if (visible) {
        const p = 0.95 + 0.12 * Math.sin(elapsed * 6.0);
        gv.scale.set(p, 1, p);
      }
    }

    // Rare parked coupe
    rareCoupeRig.group.visible = rareCoupeParked;
    if (rareCoupeParked) {
      rareCoupeRig.group.position.set(
        rareCoupeX,
        sampleGroundHeight(rareCoupeX, rareCoupeZ),
        rareCoupeZ
      );
      rareCoupeRig.group.rotation.y = rareCoupeHeading;
    }

    // Rival AI racers
    for (let i = 0; i < rivalRigs.length; i++) {
      const rig = rivalRigs[i];
      const r = rivals[i];
      if (!r || activeMission !== 'race') {
        rig.group.visible = false;
        continue;
      }
      rig.group.visible = true;
      rig.group.position.set(r.x, r.y, r.z);
      rig.group.rotation.y = r.heading;
      rig.bodyMat.color.setHex(r.colorHex);
    }

    // Pursuing police cruisers with alternating red/blue strobe lightbars
    for (let i = 0; i < policeRigs.length; i++) {
      const rig = policeRigs[i];
      const p = police[i];
      if (!p || !p.active) {
        rig.group.visible = false;
        continue;
      }
      rig.group.visible = true;
      rig.group.position.set(p.x, p.y, p.z);
      rig.group.rotation.y = p.heading;
      const flash = Math.sin(p.sirenPhase) > 0;
      if (rig.redBar && rig.blueBar) {
        rig.redBar.scale.setScalar(flash ? 1.25 : 0.65);
        rig.blueBar.scale.setScalar(flash ? 0.65 : 1.25);
      }
    }
  };

  // =========================================================================
  // 12. DYNAMIC TIME-OF-DAY & WEATHER APPLIER
  // =========================================================================
  const applyEnvironment = (cfg: EnvironmentConfig) => {
    skyMat.uniforms.uZenith.value.setHex(cfg.skyZenith);
    skyMat.uniforms.uMid.value.setHex(cfg.skyMid);
    skyMat.uniforms.uHorizon.value.setHex(cfg.skyHorizon);
    skyMat.uniforms.uGlowColor.value.setRGB(
      cfg.skyGlowColor[0],
      cfg.skyGlowColor[1],
      cfg.skyGlowColor[2]
    );
    skyMat.uniforms.uBandColor.value.setRGB(
      cfg.skyBandColor[0],
      cfg.skyBandColor[1],
      cfg.skyBandColor[2]
    );
    skyMat.uniforms.uSunColor.value.setRGB(
      cfg.sunDiscColor[0],
      cfg.sunDiscColor[1],
      cfg.sunDiscColor[2]
    );
    skyMat.uniforms.uSunSize.value = cfg.sunDiscSize;
    skyMat.uniforms.uCloudTop.value.setRGB(
      cfg.cloudColorTop[0],
      cfg.cloudColorTop[1],
      cfg.cloudColorTop[2]
    );
    skyMat.uniforms.uCloudBottom.value.setRGB(
      cfg.cloudColorBottom[0],
      cfg.cloudColorBottom[1],
      cfg.cloudColorBottom[2]
    );
    skyMat.uniforms.uCloudCoverage.value = cfg.cloudCoverage;
    skyMat.uniforms.uCloudOpacity.value = cfg.cloudOpacity;
    skyMat.uniforms.uGlowDir.value
      .set(cfg.skyGlowDir[0], cfg.skyGlowDir[1], cfg.skyGlowDir[2])
      .normalize();

    lastRoadEnv = cfg.roadEnvIntensity;
    roadDeckMat.roughness = cfg.roadRoughness;
    roadDeckMat.envMapIntensity = cfg.roadEnvIntensity * lastEnvMul;
    cwDeckMat.roughness = cfg.roadRoughness;
    cwDeckMat.envMapIntensity = cfg.roadEnvIntensity * lastEnvMul;
    apronMat.roughness = cfg.roadRoughness;
    apronMat.envMapIntensity = cfg.roadEnvIntensity * lastEnvMul;

    waterMat.uniforms.uSunDir.value
      .set(cfg.skyGlowDir[0], cfg.skyGlowDir[1], cfg.skyGlowDir[2])
      .normalize();
    waterMat.uniforms.uShallowColor.value.setHex(cfg.waterShallowColor);
    waterMat.uniforms.uDeepColor.value.setHex(cfg.waterDeepColor);
    waterMat.uniforms.uSkyHorizon.value.setHex(cfg.skyHorizon);
    waterMat.uniforms.uSkyZenith.value.setHex(cfg.skyZenith);
    waterMat.uniforms.uSparkleColor.value.setHex(cfg.waterSparkleColor);
    waterMat.uniforms.uFoamColor.value.setHex(cfg.waterFoamColor);
    waterMat.uniforms.uFogColor.value.setHex(cfg.fogColor);
    waterMat.uniforms.uFogDensity.value = 0.00105 * cfg.fogDensityMul;
    waterMat.uniforms.uFresnelStrength.value = cfg.waterFresnelStrength;

    for (let i = 0; i < wallMaterials.length; i++) {
      const wm = wallMaterials[i];
      wm.mat.emissiveIntensity = wm.baseEmissive * cfg.windowEmissive;
    }
    storefrontMat.emissiveIntensity = 0.06 + 0.85 * cfg.windowEmissive;

    envLampFactor = cfg.streetlampOpacity;
    glowPoolMat.opacity = Math.min(0.9, 0.65 * lastHaloBoost * envLampFactor);
    hubPoolMat.opacity = Math.min(0.85, 0.55 * lastHaloBoost * Math.max(0.25, envLampFactor));
    lampBulbMat.color.setHex(cfg.streetlampOpacity > 0.25 ? 0xffd27a : 0x94a3b8);

    trafficHeadlightsOn = cfg.headlightsOn;
    trafHeadMat.color.setHex(cfg.headlightsOn ? 0xfef9e7 : 0x94a3b8);
    trafPoolMat.opacity = cfg.headlightsOn ? 0.24 : 0.0;

    // Rooftop searchlights glow dramatically at night/rain/sunset, hidden in bright daytime
    for (let i = 0; i < searchlights.length; i++) {
      searchlights[i].visible = cfg.id !== 'day';
    }
    searchlightMat.opacity = cfg.id === 'night' ? 0.12 : cfg.id === 'rain' ? 0.08 : 0.05;

    sidewalkMat.color.setHex(cfg.sidewalkColor);
    crownMat.color.setHex(cfg.foliageColor);
    palmFrondMat.color.setHex(cfg.palmColor);
    rainInst.visible = cfg.rainEnabled;
    if (cfg.id === 'night') {
      parkTurfMat.color.setHex(0x1f4528);
      hillMat.color.setHex(0x8a9cb0);
    } else if (cfg.id === 'sunset') {
      parkTurfMat.color.setHex(0x4a7c43);
      hillMat.color.setHex(0xffdfc9);
    } else if (cfg.id === 'rain') {
      parkTurfMat.color.setHex(0x285432);
      hillMat.color.setHex(0xa8b8c8);
    } else {
      parkTurfMat.color.setHex(0x3f8446);
      hillMat.color.setHex(0xffffff);
    }
  };

  return {
    group: root,
    checkpoints,
    waterMesh,
    updateCheckpoints,
    updateWater,
    updateLivingCity,
    updateRain,
    updatePedestrians,
    updateMissions,
    applyEnvironment,
    setQualityLook,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
