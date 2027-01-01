export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';
export type CameraMode = 'chase' | 'hood' | 'cockpit';
export type QualityPreset = 'low' | 'medium' | 'high';
export type EnvironmentPreset = 'night' | 'sunset' | 'day' | 'rain';

export interface EnvironmentConfig {
  id: EnvironmentPreset;
  label: string;
  skyZenith: number;
  skyMid: number;
  skyHorizon: number;
  skyGlowColor: [number, number, number];
  skyGlowDir: [number, number, number];
  skyBandColor: [number, number, number];
  sunDiscColor: [number, number, number];
  sunDiscSize: number;
  cloudColorTop: [number, number, number];
  cloudColorBottom: [number, number, number];
  cloudCoverage: number;
  cloudOpacity: number;
  fogColor: number;
  fogDensityMul: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  keyOffset: [number, number, number];
  rimColor: number;
  rimIntensity: number;
  windowEmissive: number;
  roadRoughness: number;
  roadEnvIntensity: number;
  streetlampOpacity: number;
  headlightsOn: boolean;
  rainEnabled: boolean;
  tireGripMul: number;
  exposure: number;
  waterColor: number;
  waterShallowColor: number;
  waterDeepColor: number;
  waterSparkleColor: number;
  waterFoamColor: number;
  waterFresnelStrength: number;
  envIntensityMul: number;
  sidewalkColor: number;
  foliageColor: number;
  palmColor: number;
}

export const ENVIRONMENT_ORDER: EnvironmentPreset[] = ['night', 'sunset', 'day', 'rain'];

export const ENVIRONMENT_PRESETS: Record<EnvironmentPreset, EnvironmentConfig> = {
  night: {
    id: 'night',
    label: 'NIGHT',
    skyZenith: 0x050a18,
    skyMid: 0x0e1d3b,
    skyHorizon: 0x203254,
    skyGlowColor: [0.16, 0.24, 0.42],
    skyGlowDir: [-0.35, 0.26, -0.9],
    skyBandColor: [0.14, 0.08, 0.06],
    sunDiscColor: [0.85, 0.92, 1.0],
    sunDiscSize: 0.9982,
    cloudColorTop: [0.18, 0.26, 0.42],
    cloudColorBottom: [0.06, 0.09, 0.16],
    cloudCoverage: 0.46,
    cloudOpacity: 0.42,
    fogColor: 0x16243f,
    fogDensityMul: 0.95,
    hemiSky: 0x7ca6e8,
    hemiGround: 0x3b2c24,
    hemiIntensity: 0.95,
    keyColor: 0xd6e8ff,
    keyIntensity: 1.45,
    keyOffset: [55, 84, 38],
    rimColor: 0xffa860,
    rimIntensity: 0.52,
    windowEmissive: 0.95,
    roadRoughness: 0.88,
    roadEnvIntensity: 1.85,
    streetlampOpacity: 0.72,
    headlightsOn: true,
    rainEnabled: false,
    tireGripMul: 1.0,
    exposure: 1.15,
    waterColor: 0x091c34,
    waterShallowColor: 0x0f4d61,
    waterDeepColor: 0x061428,
    waterSparkleColor: 0x99d6ff,
    waterFoamColor: 0x3c6980,
    waterFresnelStrength: 0.85,
    envIntensityMul: 1.18,
    sidewalkColor: 0xb8c2d1,
    foliageColor: 0x1c3d38,
    palmColor: 0x1b4236,
  },
  sunset: {
    id: 'sunset',
    label: 'SUNSET',
    skyZenith: 0x1a235e,
    skyMid: 0xb5446e,
    skyHorizon: 0xff8d52,
    skyGlowColor: [1.0, 0.54, 0.26],
    skyGlowDir: [0.76, 0.14, -0.62],
    skyBandColor: [0.85, 0.36, 0.24],
    sunDiscColor: [1.0, 0.88, 0.56],
    sunDiscSize: 0.9964,
    cloudColorTop: [1.0, 0.78, 0.56],
    cloudColorBottom: [0.58, 0.24, 0.42],
    cloudCoverage: 0.52,
    cloudOpacity: 0.74,
    fogColor: 0xd17e6f,
    fogDensityMul: 0.62,
    hemiSky: 0xffb88c,
    hemiGround: 0x523442,
    hemiIntensity: 1.36,
    keyColor: 0xffad66,
    keyIntensity: 2.95,
    keyOffset: [110, 42, -88],
    rimColor: 0x7ca2f5,
    rimIntensity: 0.86,
    windowEmissive: 0.58,
    roadRoughness: 0.84,
    roadEnvIntensity: 1.85,
    streetlampOpacity: 0.44,
    headlightsOn: true,
    rainEnabled: false,
    tireGripMul: 1.03,
    exposure: 1.12,
    waterColor: 0x1d4d6e,
    waterShallowColor: 0x28a4b5,
    waterDeepColor: 0x152e59,
    waterSparkleColor: 0xffd58a,
    waterFoamColor: 0xebb09e,
    waterFresnelStrength: 0.94,
    envIntensityMul: 1.35,
    sidewalkColor: 0xf2dfd3,
    foliageColor: 0x2e4d3a,
    palmColor: 0x355c3c,
  },
  day: {
    id: 'day',
    label: 'DAY',
    skyZenith: 0x1356b0,
    skyMid: 0x3b92e0,
    skyHorizon: 0xbde0f5,
    skyGlowColor: [0.95, 0.92, 0.78],
    skyGlowDir: [0.48, 0.58, -0.66],
    skyBandColor: [0.18, 0.30, 0.42],
    sunDiscColor: [1.0, 0.97, 0.88],
    sunDiscSize: 0.9978,
    cloudColorTop: [1.0, 0.99, 0.97],
    cloudColorBottom: [0.70, 0.80, 0.92],
    cloudCoverage: 0.50,
    cloudOpacity: 0.76,
    fogColor: 0xb8dcf0,
    fogDensityMul: 0.50,
    hemiSky: 0xa0d0ff,
    hemiGround: 0x8f8572,
    hemiIntensity: 1.32,
    keyColor: 0xfff5de,
    keyIntensity: 2.75,
    keyOffset: [78, 108, -96],
    rimColor: 0x7fd4ff,
    rimIntensity: 0.58,
    windowEmissive: 0.0,
    roadRoughness: 0.92,
    roadEnvIntensity: 1.18,
    streetlampOpacity: 0.0,
    headlightsOn: false,
    rainEnabled: false,
    tireGripMul: 1.08,
    exposure: 1.03,
    waterColor: 0x1493b8,
    waterShallowColor: 0x20d6cc,
    waterDeepColor: 0x094c85,
    waterSparkleColor: 0xffffff,
    waterFoamColor: 0xe2f7f5,
    waterFresnelStrength: 0.88,
    envIntensityMul: 1.08,
    sidewalkColor: 0xc2c6cc,
    foliageColor: 0x2d5e3e,
    palmColor: 0x2b7543,
  },
  rain: {
    id: 'rain',
    label: 'RAIN',
    skyZenith: 0x152236,
    skyMid: 0x283b54,
    skyHorizon: 0x4f647d,
    skyGlowColor: [0.22, 0.30, 0.42],
    skyGlowDir: [-0.25, 0.42, -0.85],
    skyBandColor: [0.10, 0.14, 0.19],
    sunDiscColor: [0.78, 0.85, 0.94],
    sunDiscSize: 0.999,
    cloudColorTop: [0.42, 0.49, 0.58],
    cloudColorBottom: [0.18, 0.24, 0.33],
    cloudCoverage: 0.72,
    cloudOpacity: 0.82,
    fogColor: 0x3a4d66,
    fogDensityMul: 1.35,
    hemiSky: 0x86a3c7,
    hemiGround: 0x2e3745,
    hemiIntensity: 1.15,
    keyColor: 0xb2cae6,
    keyIntensity: 1.2,
    keyOffset: [48, 86, -34],
    rimColor: 0x7ca2cf,
    rimIntensity: 0.52,
    windowEmissive: 0.92,
    roadRoughness: 0.58,
    roadEnvIntensity: 2.35,
    streetlampOpacity: 0.82,
    headlightsOn: true,
    rainEnabled: true,
    tireGripMul: 0.84,
    exposure: 1.12,
    waterColor: 0x123247,
    waterShallowColor: 0x1e6070,
    waterDeepColor: 0x0d2136,
    waterSparkleColor: 0xb8d4f0,
    waterFoamColor: 0x7f9db0,
    waterFresnelStrength: 0.9,
    envIntensityMul: 1.1,
    sidewalkColor: 0x8c97a6,
    foliageColor: 0x1e4a3d,
    palmColor: 0x225442,
  },
};

export interface RunProgress {
  lap: number; // 1-indexed active lap
  totalLaps: number;
  nextCheckpointIndex: number; // 0..checkpointsCount-1
  checkpointsClearedInLap: number;
  totalCheckpointsCleared: number;
  checkpointsCount: number;
  elapsedTime: number; // seconds
  currentLapStartTime: number; // seconds
  lastLapTime: number | null;
  bestLapTime: number | null;
  lapTimes: number[];
  finished: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  speedKmh: number;
  gear: string;
  rpm: number;
  surface: 'asphalt' | 'curb' | 'shoulder';
  boost: number;
  isBoosting: boolean;
  isDrifting: boolean;
  driftAngleDeg: number;
  cameraMode: CameraMode;
  environment: EnvironmentPreset;
  onFoot: boolean;
  canExitVehicle: boolean;
  canEnterVehicle: boolean;
  nearbyNpcName: string | null;
  dialogue: { speaker: string; text: string } | null;
  lap: number;
  totalLaps: number;
  checkpointCleared: number;
  checkpointsCount: number;
  elapsedTime: number;
  bestLapTime: number | null;
  lastLapTime: number | null;
  lastCheckpointLabel: string;
  fps: number;
  toastText: string | null;
  cash: number;
  wantedStars: number;
  activeMission: 'race' | 'robbery' | 'delivery' | null;
  missionLabel: string | null;
  missionProgress: number; // 0..1 (robbery timer or race gates)
  racePlace: number;
  deliveryHealth: number;
  missionPrompt: string | null;
  missionBanner: { title: string; subtitle: string; tone: 'passed' | 'wanted' | 'info' } | null;
  districtName: string;
  compass: string;
  evadeProgress: number; // 0..1 escaping police pursuit
  bustProgress: number; // 0..1 getting pinned/busted by police
}

export const TOTAL_LAPS = 3;
export const CHECKPOINTS_COUNT = 5;
const BEST_LAP_STORAGE_KEY = 'night_shift_district04_best_lap_v1';

export function createInitialProgress(bestLapTime: number | null = null): RunProgress {
  return {
    lap: 1,
    totalLaps: TOTAL_LAPS,
    nextCheckpointIndex: 0,
    checkpointsClearedInLap: 0,
    totalCheckpointsCleared: 0,
    checkpointsCount: CHECKPOINTS_COUNT,
    elapsedTime: 0,
    currentLapStartTime: 0,
    lastLapTime: null,
    bestLapTime,
    lapTimes: [],
    finished: false,
  };
}

export interface CheckpointAdvanceResult {
  progress: RunProgress;
  completedLap: boolean;
  newBestLap: boolean;
  finishedRun: boolean;
}

export function advanceCheckpoint(progress: RunProgress): CheckpointAdvanceResult {
  if (progress.finished) {
    return { progress, completedLap: false, newBestLap: false, finishedRun: true };
  }

  const nextClearedInLap = progress.checkpointsClearedInLap + 1;
  const nextTotalCleared = progress.totalCheckpointsCleared + 1;

  if (nextClearedInLap < progress.checkpointsCount) {
    return {
      progress: {
        ...progress,
        nextCheckpointIndex: (progress.nextCheckpointIndex + 1) % progress.checkpointsCount,
        checkpointsClearedInLap: nextClearedInLap,
        totalCheckpointsCleared: nextTotalCleared,
      },
      completedLap: false,
      newBestLap: false,
      finishedRun: false,
    };
  }

  // Completed a lap!
  const lapTime = progress.elapsedTime - progress.currentLapStartTime;
  const newBestLap = progress.bestLapTime === null || lapTime < progress.bestLapTime;
  const bestLapTime = newBestLap ? lapTime : progress.bestLapTime;
  const lapTimes = [...progress.lapTimes, lapTime];
  const finishedRun = progress.lap >= progress.totalLaps;

  return {
    progress: {
      ...progress,
      lap: finishedRun ? progress.totalLaps : progress.lap + 1,
      nextCheckpointIndex: 0,
      checkpointsClearedInLap: finishedRun ? progress.checkpointsCount : 0,
      totalCheckpointsCleared: nextTotalCleared,
      currentLapStartTime: progress.elapsedTime,
      lastLapTime: lapTime,
      bestLapTime,
      lapTimes,
      finished: finishedRun,
    },
    completedLap: true,
    newBestLap,
    finishedRun,
  };
}

export function formatTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '--:--.-';
  const totalTenths = Math.floor(seconds * 10);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const secs = totalSeconds % 60;
  const mins = Math.floor(totalSeconds / 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function loadBestLapTime(): number | null {
  try {
    const raw = window.localStorage.getItem(BEST_LAP_STORAGE_KEY);
    if (!raw) return null;
    const val = Number(raw);
    return Number.isFinite(val) && val > 0 ? val : null;
  } catch {
    return null;
  }
}

export function saveBestLapTime(seconds: number): void {
  try {
    window.localStorage.setItem(BEST_LAP_STORAGE_KEY, String(seconds));
  } catch {
    // Ignore storage quota/privacy mode failures
  }
}

export type WaterQuality = 'flat' | 'ripples' | 'ultra';

export interface QualitySettings {
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  antialias: boolean;
  anisotropyCap: number;
  fogDensity: number;
  haloOpacityBoost: number;
  puddlesEnabled: boolean;
  cloudsEnabled: boolean;
  waterQuality: WaterQuality;
  clearcoatStrength: number;
  envMapIntensityMul: number;
}

export function getQualitySettings(preset: QualityPreset, isSoftwareGl: boolean): QualitySettings {
  if (isSoftwareGl) {
    return {
      pixelRatioCap: preset === 'low' ? 0.75 : 1.0,
      shadowsEnabled: false,
      shadowMapSize: 512,
      antialias: false,
      anisotropyCap: preset === 'high' ? 8 : preset === 'medium' ? 4 : 2,
      fogDensity: preset === 'high' ? 0.00145 : preset === 'medium' ? 0.00135 : 0.00125,
      haloOpacityBoost: preset === 'high' ? 1.25 : preset === 'medium' ? 1.0 : 0.85,
      puddlesEnabled: preset !== 'low',
      cloudsEnabled: preset !== 'low',
      waterQuality: preset === 'low' ? 'flat' : preset === 'high' ? 'ultra' : 'ripples',
      clearcoatStrength: preset === 'low' ? 0.25 : preset === 'high' ? 1.0 : 0.85,
      envMapIntensityMul: preset === 'low' ? 0.48 : preset === 'high' ? 1.35 : 1.05,
    };
  }
  if (preset === 'low') {
    return {
      pixelRatioCap: 0.75,
      shadowsEnabled: false,
      shadowMapSize: 512,
      antialias: false,
      anisotropyCap: 2,
      fogDensity: 0.00125,
      haloOpacityBoost: 0.85,
      puddlesEnabled: false,
      cloudsEnabled: false,
      waterQuality: 'flat',
      clearcoatStrength: 0.2,
      envMapIntensityMul: 0.45,
    };
  }
  if (preset === 'high') {
    return {
      pixelRatioCap: 1.25,
      shadowsEnabled: true,
      shadowMapSize: 1024,
      antialias: true,
      anisotropyCap: 16,
      fogDensity: 0.00145,
      haloOpacityBoost: 1.28,
      puddlesEnabled: true,
      cloudsEnabled: true,
      waterQuality: 'ultra',
      clearcoatStrength: 1.0,
      envMapIntensityMul: 1.35,
    };
  }
  return {
    pixelRatioCap: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 512,
    antialias: true,
    anisotropyCap: 8,
    fogDensity: 0.00135,
    haloOpacityBoost: 1.0,
    puddlesEnabled: true,
    cloudsEnabled: true,
    waterQuality: 'ripples',
    clearcoatStrength: 0.85,
    envMapIntensityMul: 1.05,
  };
}
