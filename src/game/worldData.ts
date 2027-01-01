export interface Vec2 {
  x: number;
  z: number;
}

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  kind: 'building' | 'pillar' | 'barrier';
}

export interface BuildingLot {
  id: number;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  archetype: 0 | 1 | 2 | 3; // 0: low-rise commercial, 1: mid-rise office, 2: high tower, 3: industrial warehouse
  rotationY: number;
  tintHex: number;
  accentHex: number;
  hasRoofAntenna: boolean;
  hasWaterTank: boolean;
  hasHvac: boolean;
}

export interface CheckpointDef {
  index: number;
  label: string;
  x: number;
  z: number;
  radius: number;
}

export interface StreetlightDef {
  x: number;
  z: number;
  rotationY: number;
}

export interface TreeDef {
  x: number;
  z: number;
  scale: number;
  variant: 0 | 1; // 0: rounded canopy, 1: slender urban cypress/maple
}

export interface BillboardDef {
  x: number;
  y: number;
  z: number;
  rotationY: number;
  width: number;
  height: number;
  style: 0 | 1 | 2 | 3; // picks procedural neon sign texture
}

export interface TrafficSignalDef {
  x: number;
  z: number;
  rotationY: number;
  axis: 'x' | 'z';
  crossIdx: number;
}

export interface ParkedCarDef {
  x: number;
  z: number;
  heading: number;
  colorHex: number;
  archetype: 'sedan' | 'van' | 'coupe';
}

export interface StreetPropDef {
  x: number;
  z: number;
  rotationY: number;
  kind: 'bus_stop' | 'hydrant' | 'trash_can' | 'cafe_table' | 'news_box';
}

export interface MetroLoopDef {
  halfSize: number; // centered at (0,0) square elevated loop running above avenues
  railY: number;
  stations: { name: string; x: number; z: number; rotY: number }[];
}

export interface HarborCraneDef {
  x: number;
  z: number;
  rotationY: number;
}

export interface PalmTreeDef {
  x: number;
  z: number;
  scale: number;
  rotationY: number;
  lean: number; // radians lean angle for organic coastal breeze silhouette
  groundY: number;
}

export interface BeachPropDef {
  x: number;
  z: number;
  rotationY: number;
  kind: 'umbrella' | 'lounger';
  stripeStyle: 0 | 1 | 2;
  groundY: number;
}

export interface StormDrainDef {
  x: number;
  z: number;
  rotationY: number;
}

export interface DistantTowerDef {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  tintHex: number;
}

export interface CausewayDef {
  startX: number; // connects seamlessly to east perimeter seawall gap
  endX: number;
  centerZ: number;
  halfWidth: number;
  pillarSpacing: number;
  lampSpacing: number;
}

export interface BeachStripDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  lifeguardX: number;
  lifeguardZ: number;
}

export interface ParkBlockDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cx: number;
  cz: number;
}

export interface ParkPropDef {
  x: number;
  z: number;
  rotationY: number;
  scale: number;
}

export interface ParkDef {
  blocks: ParkBlockDef[];
  pond: { x: number; z: number; radius: number };
  plaza: { x: number; z: number; radius: number };
  paths: { x: number; z: number; w: number; d: number; rotY: number }[];
  benches: ParkPropDef[];
  lanterns: { x: number; z: number }[];
  bushes: ParkPropDef[];
}

export interface TougePoint {
  x: number;
  y: number;
  z: number;
}

export interface HillDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  gapZ: number;
  gapHalfWidth: number;
  overlook: { x: number; y: number; z: number; radius: number };
  tougePoints: TougePoint[];
}

export type MissionKind = 'race' | 'robbery' | 'delivery';

export interface MissionMarkerDef {
  kind: MissionKind;
  title: string;
  x: number;
  z: number;
  radius: number;
  colorHex: number;
  rewardCash: number;
}

export interface PierDef {
  startX: number;
  endX: number;
  centerZ: number;
  halfWidth: number;
  wheelX: number;
  wheelZ: number;
}

export interface WorldConfig {
  islandHalfSize: number; // ~532m -> ~1064m x 1064m main city island
  boundaryHalfSize: number; // hard barrier collision limit (496m)
  roadCoords: number[]; // x & z centers of every road
  roadWidth: number;
  sidewalkWidth: number;
  spawn: { x: number; z: number; heading: number };
  garageCenter: Vec2;
  checkpoints: CheckpointDef[];
  buildings: BuildingLot[];
  colliders: AABB[];
  streetlights: StreetlightDef[];
  trees: TreeDef[];
  palmTrees: PalmTreeDef[];
  billboards: BillboardDef[];
  trafficSignals: TrafficSignalDef[];
  harborCranes: HarborCraneDef[];
  causeway: CausewayDef;
  beach: BeachStripDef;
  pier: PierDef;
  beachProps: BeachPropDef[];
  stormDrains: StormDrainDef[];
  distantTowers: DistantTowerDef[];
  park: ParkDef;
  westHill: HillDef;
  missionMarkers: MissionMarkerDef[];
  raceCheckpoints: CheckpointDef[];
  parkedCars: ParkedCarDef[];
  streetProps: StreetPropDef[];
  metroLoop: MetroLoopDef;
}

// Deterministic PRNG (Mulberry32) so the city is identical across loads & tests
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Massive GTA V-inspired 9x9 avenue grid (160m block pitch, ~1.38km x 1.38km main city island — 64 full city blocks!)
export const ROAD_COORDS = [-640, -480, -320, -160, 0, 160, 320, 480, 640];
export const ROAD_WIDTH = 24;
export const SIDEWALK_WIDTH = 5.0;
export const ISLAND_HALF_SIZE = 692;
export const BOUNDARY_HALF_SIZE = 656; // Outer edge of perimeter coastal ring road (640 + 16)

export const GARAGE_CENTER: Vec2 = { x: 0, z: 210 };

// Heading convention: 0 means facing -Z (north), positive yaw turns left (CCW in XZ viewed from above)
// forward vector = (-sin(heading), -cos(heading))
export const SPAWN_POINT = {
  x: 0,
  z: 186,
  heading: 0,
};

export const CHECKPOINTS: CheckpointDef[] = [
  { index: 0, label: 'Central Exchange', x: 0, z: 0, radius: 14 },
  { index: 1, label: 'East Docklands', x: 320, z: 0, radius: 14 },
  { index: 2, label: 'North Harbor', x: 320, z: -320, radius: 14 },
  { index: 3, label: 'Bayfront Strip', x: -320, z: -320, radius: 14 },
  { index: 4, label: 'West Industrial', x: -320, z: 160, radius: 14 },
];

// Sweeping GTA V-style coastal ridge west of seawall gap (x = -656, z = 0)
export const WEST_HILL_DEF: HillDef = {
  minX: -980,
  maxX: -656,
  minZ: -340,
  maxZ: 340,
  gapZ: 0,
  gapHalfWidth: 14,
  overlook: { x: -892, y: 28, z: -18, radius: 30 },
  tougePoints: [
    { x: -656, y: 0, z: 0 },
    { x: -702, y: 1.5, z: 0 },
    { x: -748, y: 6.2, z: 64 },
    { x: -796, y: 12.0, z: 112 },
    { x: -846, y: 18.2, z: 58 },
    { x: -832, y: 22.8, z: -38 },
    { x: -872, y: 26.2, z: -82 },
    { x: -892, y: 28.0, z: -18 },
  ],
};

export const RACE_CHECKPOINTS: CheckpointDef[] = [
  { index: 0, label: 'West Midtown', x: -320, z: 0, radius: 14 },
  { index: 1, label: 'Touge Gate', x: -640, z: 0, radius: 14 },
  { index: 2, label: 'Lower Hairpin', x: -748, z: 64, radius: 14 },
  { index: 3, label: 'Upper Switchback', x: -832, z: -38, radius: 14 },
  { index: 4, label: 'Skyline Overlook', x: -892, z: -18, radius: 17 },
];

export const MISSION_MARKERS: MissionMarkerDef[] = [
  {
    kind: 'race',
    title: 'Touge Sprint',
    x: -160,
    z: 0,
    radius: 9.5,
    colorHex: 0x3b82f6, // glowing blue cylinder
    rewardCash: 2000,
  },
  {
    kind: 'robbery',
    title: 'Corner Market',
    x: 184,
    z: 143,
    radius: 5.2,
    colorHex: 0xef4444, // glowing red cylinder
    rewardCash: 1500,
  },
  {
    kind: 'delivery',
    title: 'Chop Shop Coupe',
    x: 320,
    z: 320,
    radius: 7.5,
    colorHex: 0xfacc15, // glowing yellow cylinder
    rewardCash: 1200,
  },
];

// Precomputed Catmull-Rom polyline for ultra-fast deterministic touge road sampling
export interface TougeSample {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  dist: number;
}

function buildTougeSamples(pts: TougePoint[], segPerSpan = 16): TougeSample[] {
  const out: TougeSample[] = [];
  const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) => {
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      0.5 *
      (2 * p1 +
        (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
    );
  };
  let accum = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const steps = i === pts.length - 2 ? segPerSpan + 1 : segPerSpan;
    for (let s = 0; s < steps; s++) {
      const t = s / segPerSpan;
      const x = catmull(p0.x, p1.x, p2.x, p3.x, t);
      const y = Math.max(0, catmull(p0.y, p1.y, p2.y, p3.y, t));
      const z = catmull(p0.z, p1.z, p2.z, p3.z, t);
      if (out.length > 0) {
        const prev = out[out.length - 1];
        accum += Math.hypot(x - prev.x, z - prev.z);
      }
      out.push({ x, y, z, tx: -1, tz: 0, dist: accum });
    }
  }
  for (let i = 0; i < out.length; i++) {
    const prev = out[Math.max(0, i - 1)];
    const next = out[Math.min(out.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    out[i].tx = dx / len;
    out[i].tz = dz / len;
  }
  return out;
}

export const TOUGE_SAMPLES: TougeSample[] = buildTougeSamples(WEST_HILL_DEF.tougePoints, 18);
export const TOUGE_HALF_WIDTH = 9.0;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Finds nearest point on the precomputed touge spline.
 */
export function nearestTougeSample(x: number, z: number): { dist: number; y: number; sample: TougeSample } {
  let bestD2 = Infinity;
  let best = TOUGE_SAMPLES[0];
  for (let i = 0; i < TOUGE_SAMPLES.length; i++) {
    const s = TOUGE_SAMPLES[i];
    const dx = x - s.x;
    const dz = z - s.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = s;
    }
  }
  return { dist: Math.sqrt(bestD2), y: best.y, sample: best };
}

/**
 * Checks whether (x, z) lies on the winding asphalt touge road or scenic overlook pad.
 */
export function isOnTougeRoad(x: number, z: number): boolean {
  if (x > WEST_HILL_DEF.maxX + 6) return false;
  const ov = WEST_HILL_DEF.overlook;
  if (Math.hypot(x - ov.x, z - ov.z) <= ov.radius - 2) return true;
  return nearestTougeSample(x, z).dist <= TOUGE_HALF_WIDTH;
}

/**
 * Deterministic terrain height sampler shared by physics, worldBuilder, vehicles, and tests.
 * Returns 0 everywhere in the flat city, east causeway, and beach strip.
 */
export function sampleGroundHeight(x: number, z: number): number {
  const hDef = WEST_HILL_DEF;
  if (x >= hDef.maxX) return 0;

  // Normalized peninsula envelope fading smoothly into bay along outer west/north/south edges
  const westIn = smoothstep(hDef.minX, hDef.minX + 78, x);
  const eastSeam = smoothstep(hDef.maxX, hDef.maxX - 38, x);
  const edgeZ = 1 - smoothstep(hDef.maxZ - 85, hDef.maxZ, Math.abs(z));
  const envelope = Math.min(1, westIn * edgeZ);

  // Smooth rolling ridge heightfield peaking cleanly near scenic Overlook
  const dx = (x + 885) / 160;
  const dz = (z + 12) / 215;
  const ridge = Math.exp(-(dx * dx * 0.85 + dz * dz * 0.72)) * 31.5;
  const undul =
    (Math.sin(x * 0.022) * Math.cos(z * 0.019) * 2.6 +
      Math.sin((x + z) * 0.014) * 1.8) *
    eastSeam;
  let baseH = Math.max(-2.6, (ridge + undul + 1.2) * envelope - (1 - envelope) * 2.6);

  // Seamless ramp connection right against the west seawall apron
  if (x > hDef.maxX - 34 && Math.abs(z) < 42) {
    const seamBlend = smoothstep(hDef.maxX - 34, hDef.maxX, x) * (1 - smoothstep(14, 42, Math.abs(z)));
    baseH = baseH * (1 - seamBlend);
  }

  // Blend smoothly into flat scenic Overlook plateau
  const ov = hDef.overlook;
  const dOv = Math.hypot(x - ov.x, z - ov.z);
  if (dOv < ov.radius + 22) {
    const t = 1 - smoothstep(ov.radius - 2, ov.radius + 22, dOv);
    baseH = baseH * (1 - t) + ov.y * t;
  }

  // Carve & flatten smooth cross-slope right along the winding touge drift road
  const nearest = nearestTougeSample(x, z);
  if (nearest.dist < TOUGE_HALF_WIDTH + 18) {
    const t = 1 - smoothstep(TOUGE_HALF_WIDTH + 0.5, TOUGE_HALF_WIDTH + 18, nearest.dist);
    baseH = baseH * (1 - t) + nearest.y * t;
  }

  return Math.max(-2.8, baseH);
}

/**
 * Deterministic unit upward surface normal via central finite differences.
 */
export function sampleGroundNormal(x: number, z: number): { nx: number; ny: number; nz: number } {
  if (x >= WEST_HILL_DEF.maxX - 0.5) {
    return { nx: 0, ny: 1, nz: 0 };
  }
  const e = 1.1;
  const hL = sampleGroundHeight(x - e, z);
  const hR = sampleGroundHeight(x + e, z);
  const hD = sampleGroundHeight(x, z - e);
  const hU = sampleGroundHeight(x, z + e);
  const nx = hL - hR;
  const ny = 2 * e;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { nx: nx / len, ny: ny / len, nz: nz / len };
}

export type AudioZone = 'city' | 'coast' | 'park' | 'hill';

/**
 * Classifies current player location for real-time spatial Web Audio ambience crossfading.
 */
export function getAudioZone(x: number, z: number): AudioZone {
  if (x < -645) return 'hill';
  if (x > 610 || z < -610 || z > 610) return 'coast';
  if (z >= -148 && z <= -12 && Math.abs(x) >= 14 && Math.abs(x) <= 148) return 'park';
  return 'city';
}

/**
 * Shared single-source-of-truth intersection light cycle so cars stop on actual red lenses.
 */
export function getTrafficLightState(
  elapsed: number,
  crossIdx: number,
  axis: 'x' | 'z'
): 'green' | 'amber' | 'red' {
  const phase = (elapsed + crossIdx * 1.9) % 10;
  if (axis === 'z') {
    if (phase < 5.0) return 'green';
    if (phase < 6.4) return 'amber';
    return 'red';
  }
  // X-axis runs opposite to Z-axis with a short clearance window
  if (phase < 6.4) return 'red';
  if (phase < 8.8) return 'green';
  return 'amber';
}

/**
 * Human-readable real-life neighborhood name for HUD location indicator & discovery toasts.
 */
export function getDistrictName(x: number, z: number): string {
  if (Math.abs(x - GARAGE_CENTER.x) < 28 && z > 178 && z < 238) return 'HUB 04 · Garage';
  if (x < -656) {
    return Math.hypot(x - WEST_HILL_DEF.overlook.x, z - WEST_HILL_DEF.overlook.z) < 46
      ? 'Skyline Overlook'
      : 'Coastal Touge';
  }
  if (x > 1036) return 'Ocean Pier';
  if (x > 912) return 'Miami Beach';
  if (x > 656) return 'Bay Causeway';
  if (z >= -148 && z <= -12 && Math.abs(x) >= 14 && Math.abs(x) <= 148) return 'Central Park';
  if (z < -420) return 'North Harbor';
  if (z > 420) return 'South Marina';
  if (x > 340) return 'Brickell Bayfront';
  if (x < -340 && z > -80) return 'West Industrial';
  if (Math.abs(x) < 185 && Math.abs(z) < 185) return 'Downtown Core';
  return 'District 04 Midtown';
}

const COMPASS_LABELS = ['N', 'NW', 'W', 'SW', 'S', 'SE', 'E', 'NE'] as const;
export function getCompassLabel(headingRad: number): string {
  const norm = ((headingRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const idx = Math.round(norm / (Math.PI / 4)) % 8;
  return COMPASS_LABELS[idx];
}

export function buildWorldData(): WorldConfig {
  const rng = mulberry32(4042026);
  const buildings: BuildingLot[] = [];
  const colliders: AABB[] = [];
  const streetlights: StreetlightDef[] = [];
  const trees: TreeDef[] = [];
  const billboards: BillboardDef[] = [];
  const trafficSignals: TrafficSignalDef[] = [];
  const harborCranes: HarborCraneDef[] = [];

  const blockPad = ROAD_WIDTH / 2 + SIDEWALK_WIDTH; // 17.0m from road center
  let idCounter = 0;

  const causeway: CausewayDef = {
    startX: BOUNDARY_HALF_SIZE, // 656m (connects right off x=640, z=0 East Bayfront)
    endX: 916,
    centerZ: 0,
    halfWidth: 12, // 24m wide 4-lane coastal causeway
    pillarSpacing: 40,
    lampSpacing: 36,
  };

  const beach: BeachStripDef = {
    minX: 912,
    maxX: 1052,
    minZ: -310,
    maxZ: 310,
    lifeguardX: 1002,
    lifeguardZ: -64,
  };

  const pier: PierDef = {
    startX: 1038,
    endX: 1175,
    centerZ: 120,
    halfWidth: 9.5,
    wheelX: 1148,
    wheelZ: 120,
  };

  const palmTrees: PalmTreeDef[] = [];
  const beachProps: BeachPropDef[] = [];
  const stormDrains: StormDrainDef[] = [];
  const distantTowers: DistantTowerDef[] = [];

  // Vibrant GTA V / Vice City coastal & urban architectural palette (Art Deco pastels + sleek glass + warm stone)
  const bodyTints = [0xe8ecf2, 0xf2ece1, 0xd8e8f2, 0xffe4e6, 0xccfbf1, 0xfef3c7, 0xe0e7ff, 0xf1e8de];
  const accentTints = [0x22d3ee, 0xf59e0b, 0xfb7185, 0x38bdf8, 0xf8fafc];

  // Iterate over the 8x8 city blocks between the 9x9 avenues
  for (let bx = 0; bx < ROAD_COORDS.length - 1; bx++) {
    for (let bz = 0; bz < ROAD_COORDS.length - 1; bz++) {
      const minX = ROAD_COORDS[bx] + blockPad;
      const maxX = ROAD_COORDS[bx + 1] - blockPad;
      const minZ = ROAD_COORDS[bz] + blockPad;
      const maxZ = ROAD_COORDS[bz + 1] - blockPad;
      const blockW = maxX - minX; // ~126m
      const blockD = maxZ - minZ; // ~126m
      const centerX = (minX + maxX) * 0.5;
      const centerZ = (minZ + maxZ) * 0.5;

      const distFromCore = Math.hypot(centerX, centerZ);
      const distFromHub = Math.hypot(centerX - GARAGE_CENTER.x, centerZ - GARAGE_CENTER.z);
      const isCentralCore = distFromCore < 225;
      const isNorthHarbor = centerZ < -420;
      const isWestIndustrial = centerX < -380 && centerZ > -80;

      // Dedicated small urban park flanking south-west / south-east of Hub 04 exit for lush breathing room
      const isHubParkBlock = Math.abs(centerX) === 80 && centerZ === 240;
      // Two adjacent central blocks (-160..160, -160..0) turned into lush Central City Park (zero buildings!)
      const isCentralParkBlock = (bx === 3 || bx === 4) && bz === 3;
      if (isCentralParkBlock) {
        continue;
      }

      // Subdivide each block into a 2x2 sub-lot cluster with wide drifting alleys
      const subCols = 2;
      const subRows = 2;
      const alley = 11;
      const lotW = (blockW - alley) / subCols;
      const lotD = (blockD - alley) / subRows;

      // Coastal Miami palm trees + urban trees lining boulevard sidewalks
      const treeInset = 2.8;
      for (const offset of [-44, -18, 18, 44]) {
        const pushBoulevardTree = (tx: number, tz: number) => {
          const nearCentralOrCoast = Math.abs(tx) < 30 || tx > 300 || Math.abs(tz) < 30 || Math.abs(tz) > 340;
          if (nearCentralOrCoast || rng() < 0.58) {
            palmTrees.push({
              x: tx,
              z: tz,
              scale: 0.92 + rng() * 0.42,
              rotationY: rng() * Math.PI * 2,
              lean: 0.04 + rng() * 0.14,
              groundY: 0.22,
            });
          } else if (rng() < 0.65) {
            trees.push({
              x: tx,
              z: tz,
              scale: 0.85 + rng() * 0.4,
              variant: rng() < 0.5 ? 0 : 1,
            });
          }
        };
        if (rng() < 0.78) pushBoulevardTree(centerX + offset, minZ - treeInset);
        if (rng() < 0.78) pushBoulevardTree(centerX + offset, maxZ + treeInset);
        if (rng() < 0.74) pushBoulevardTree(minX - treeInset, centerZ + offset);
        if (rng() < 0.74) pushBoulevardTree(maxX + treeInset, centerZ + offset);
      }

      for (let sc = 0; sc < subCols; sc++) {
        for (let sr = 0; sr < subRows; sr++) {
          const lx = minX + lotW * 0.5 + sc * (lotW + alley);
          const lz = minZ + lotD * 0.5 + sr * (lotD + alley);

          // Leave open pocket parks flanking the Garage Hub exit so sightline & skyline feel open
          if (isHubParkBlock && Math.abs(lx) < 72 && lz > 165 && lz < 260) {
            for (let t = 0; t < 4; t++) {
              palmTrees.push({
                x: lx + (rng() - 0.5) * 28,
                z: lz + (rng() - 0.5) * 28,
                scale: 1.05 + rng() * 0.45,
                rotationY: rng() * Math.PI * 2,
                lean: 0.06 + rng() * 0.16,
                groundY: 0.22,
              });
            }
            for (let t = 0; t < 2; t++) {
              trees.push({
                x: lx + (rng() - 0.5) * 24,
                z: lz + (rng() - 0.5) * 24,
                scale: 1.0 + rng() * 0.45,
                variant: 0,
              });
            }
            continue;
          }

          // Slightly inset buildings inside their lots for generous sidewalks
          const inset = 5.0 + rng() * 3.5;
          const w = Math.max(22, lotW - inset * 2);
          const d = Math.max(22, lotD - inset * 2);

          let archetype: 0 | 1 | 2 | 3;
          let height: number;
          const isEastBayfront = centerX > 360;
          if (isCentralCore) {
            archetype = rng() < 0.84 ? 2 : 1;
            // Dramatic supertall GTA V downtown skyline spires reaching up to ~196m!
            height = archetype === 2 ? 104 + rng() * 92 : 48 + rng() * 32;
          } else if (isEastBayfront) {
            // Sleek Miami Brickell / Bayfront glass condo skyline overlooking the causeway
            archetype = rng() < 0.72 ? 2 : 1;
            height = archetype === 2 ? 64 + rng() * 68 : 34 + rng() * 26;
          } else if (isNorthHarbor) {
            archetype = rng() < 0.42 ? 3 : rng() < 0.75 ? 0 : 1;
            height = archetype === 3 ? 12 + rng() * 8 : archetype === 1 ? 26 + rng() * 20 : 14 + rng() * 12;
          } else if (isWestIndustrial) {
            archetype = rng() < 0.58 ? 3 : 0;
            height = archetype === 3 ? 12 + rng() * 9 : 16 + rng() * 12;
          } else if (distFromHub < 180) {
            archetype = rng() < 0.55 ? 2 : 1;
            height = archetype === 2 ? 48 + rng() * 36 : 26 + rng() * 22;
          } else {
            const roll = rng();
            if (roll < 0.18) {
              archetype = 3;
              height = 12 + rng() * 8;
            } else if (roll < 0.44) {
              archetype = 0;
              height = 16 + rng() * 16;
            } else if (roll < 0.72) {
              archetype = 1;
              height = 32 + rng() * 26;
            } else {
              archetype = 2;
              height = 60 + rng() * 44;
            }
          }

          // Snap heights to multiples of floor height (4m) for crisp window alignment
          height = Math.round(height / 4) * 4;

          buildings.push({
            id: idCounter++,
            x: lx,
            z: lz,
            width: w,
            depth: d,
            height,
            archetype,
            rotationY: 0,
            tintHex: bodyTints[Math.floor(rng() * bodyTints.length)],
            accentHex: accentTints[Math.floor(rng() * accentTints.length)],
            hasRoofAntenna: archetype === 2 || (archetype === 1 && rng() < 0.4),
            hasWaterTank: archetype === 0 && rng() < 0.48,
            hasHvac: rng() < 0.82,
          });

          colliders.push({
            minX: lx - w * 0.5,
            maxX: lx + w * 0.5,
            minZ: lz - d * 0.5,
            maxZ: lz + d * 0.5,
            kind: 'building',
          });

          // Mount glowing neon billboards on prominent mid-rise/tower facades facing avenues
          if ((archetype === 1 || archetype === 2 || archetype === 0) && rng() < 0.22 && height >= 16) {
            const faceSouth = lz < 0 ? rng() < 0.65 : rng() < 0.45;
            const bw = Math.min(w * 0.72, 22);
            const bh = 6.2;
            const by = Math.min(height - 5, 11 + Math.floor(rng() * 12));
            if (faceSouth) {
              billboards.push({
                x: lx,
                y: by,
                z: lz + d * 0.5 + 0.35,
                rotationY: 0,
                width: bw,
                height: bh,
                style: Math.floor(rng() * 4) as 0 | 1 | 2 | 3,
              });
            } else {
              billboards.push({
                x: lx + (lx > 0 ? -d * 0.5 - 0.35 : w * 0.5 + 0.35),
                y: by,
                z: lz,
                rotationY: lx > 0 ? -Math.PI / 2 : Math.PI / 2,
                width: bw,
                height: bh,
                style: Math.floor(rng() * 4) as 0 | 1 | 2 | 3,
              });
            }
          }
        }
      }
    }
  }

  // Dense coastal palms lining the east seawall boulevard & sandy beach strip
  for (let pz = -620; pz <= 620; pz += 34) {
    if (Math.abs(pz) < 18) continue; // keep causeway entrance completely clear
    palmTrees.push({
      x: BOUNDARY_HALF_SIZE - 1.5 + (rng() - 0.5) * 1.2,
      z: pz + (rng() - 0.5) * 8,
      scale: 0.98 + rng() * 0.4,
      rotationY: rng() * Math.PI * 2,
      lean: 0.08 + rng() * 0.16,
      groundY: 0.05,
    });
  }

  // Lush Miami Beach palm groves flanking the sandy strip & turnaround apron
  for (let bz = beach.minZ + 18; bz <= beach.maxZ - 18; bz += 20) {
    const inRoadApron = Math.abs(bz) < 20 || Math.abs(bz - pier.centerZ) < 14;
    const xBase = inRoadApron ? beach.minX + 52 : beach.minX + 20;
    palmTrees.push({
      x: xBase + rng() * 28,
      z: bz + (rng() - 0.5) * 9,
      scale: 0.95 + rng() * 0.48,
      rotationY: rng() * Math.PI * 2,
      lean: 0.10 + rng() * 0.22,
      groundY: 0.0,
    });
    if (rng() < 0.72) {
      palmTrees.push({
        x: beach.minX + 56 + rng() * 24,
        z: bz + (rng() - 0.5) * 10,
        scale: 0.85 + rng() * 0.42,
        rotationY: rng() * Math.PI * 2,
        lean: 0.08 + rng() * 0.2,
        groundY: -0.04,
      });
    }
  }

  // White beach umbrellas & paired loungers facing the turquoise Atlantic shoreline
  for (let uz = beach.minZ + 28; uz <= beach.maxZ - 28; uz += 22) {
    if (Math.abs(uz - beach.lifeguardZ) < 16 || Math.abs(uz - pier.centerZ) < 18) continue;
    const ux = beach.minX + 88 + (rng() - 0.5) * 14;
    const style = (Math.floor(rng() * 3) as 0 | 1 | 2);
    beachProps.push({
      x: ux,
      z: uz,
      rotationY: rng() * Math.PI * 2,
      kind: 'umbrella',
      stripeStyle: style,
      groundY: -0.18,
    });
    // Twin loungers angled toward the eastern ocean
    for (const off of [-2.4, 2.4]) {
      beachProps.push({
        x: ux - 1.0,
        z: uz + off,
        rotationY: -Math.PI * 0.5 + (rng() - 0.5) * 0.22,
        kind: 'lounger',
        stripeStyle: style,
        groundY: -0.16,
      });
    }
  }

  // Lifeguard tower collider (so car can't drive straight through it)
  colliders.push({
    minX: beach.lifeguardX - 3.2,
    maxX: beach.lifeguardX + 3.2,
    minZ: beach.lifeguardZ - 3.2,
    maxZ: beach.lifeguardZ + 3.2,
    kind: 'pillar',
  });

  // Storm drain grates along curb edges of roads
  const drainOff = ROAD_WIDTH * 0.5 - 1.05;
  for (const r of ROAD_COORDS) {
    for (let s = -600; s <= 600; s += 80) {
      let nearInt = false;
      for (const cross of ROAD_COORDS) {
        if (Math.abs(s - cross) < 22) {
          nearInt = true;
          break;
        }
      }
      if (nearInt) continue;
      stormDrains.push({ x: r - drainOff, z: s, rotationY: 0 });
      stormDrains.push({ x: r + drainOff, z: s + 40, rotationY: 0 });
      stormDrains.push({ x: s, z: r - drainOff, rotationY: Math.PI * 0.5 });
      stormDrains.push({ x: s + 40, z: r + drainOff, rotationY: Math.PI * 0.5 });
    }
  }

  // Distant coastal horizon glass towers encircling all 4 horizons for massive big-city depth
  const skylineColors = [0xa8cbe0, 0xd8e8f2, 0x9abed8, 0xe8dfd5, 0x8fb8d6, 0xb8c6d8];
  for (let i = 0; i < 20; i++) {
    const north = i < 10;
    const tx = 860 + (i % 10) * 85 - 240 + (rng() - 0.5) * 40;
    const tz = north ? -860 - rng() * 240 : 860 + rng() * 240;
    distantTowers.push({
      x: tx,
      z: tz,
      width: 34 + rng() * 28,
      depth: 32 + rng() * 26,
      height: 75 + rng() * 125,
      tintHex: skylineColors[i % skylineColors.length],
    });
  }
  // North, South & Far-West outer metropolis rings across the water/hills
  for (let i = 0; i < 48; i++) {
    const side = i % 3; // 0: north shore, 1: south shore, 2: far west behind hills
    let tx = 0;
    let tz = 0;
    if (side === 0) {
      tx = -1080 + (i / 3) * 128 + (rng() - 0.5) * 55;
      tz = -1120 - rng() * 280;
    } else if (side === 1) {
      tx = -1020 + (i / 3) * 126 + (rng() - 0.5) * 55;
      tz = 1100 + rng() * 260;
    } else {
      tx = -1260 - rng() * 240;
      tz = -920 + (i / 3) * 118 + (rng() - 0.5) * 45;
    }
    distantTowers.push({
      x: tx,
      z: tz,
      width: 40 + rng() * 40,
      depth: 38 + rng() * 34,
      height: 68 + rng() * 145,
      tintHex: skylineColors[(i + 2) % skylineColors.length],
    });
  }

  // Garage Hub structural side pillars (wide open bay along x = 0 so you can drive straight through!)
  const hubHalfSpanX = 13.0;
  const hubHalfDepthZ = 14;
  for (const sx of [-1, 1]) {
    const px = GARAGE_CENTER.x + sx * hubHalfSpanX;
    colliders.push({
      minX: px - 1.2,
      maxX: px + 1.2,
      minZ: GARAGE_CENTER.z - hubHalfDepthZ,
      maxZ: GARAGE_CENTER.z + hubHalfDepthZ,
      kind: 'pillar',
    });
  }

  // Streetlights along both sides of every road segment (skipping intersections & Garage Hub)
  const lampOffset = ROAD_WIDTH * 0.5 + 1.5;
  for (const roadPos of ROAD_COORDS) {
    for (let s = -610; s <= 610; s += 62) {
      let nearIntersection = false;
      for (const cross of ROAD_COORDS) {
        if (Math.abs(s - cross) < 24) {
          nearIntersection = true;
          break;
        }
      }
      if (nearIntersection) continue;
      if (roadPos === 0 && s > 186 && s < 236) continue;

      const side = Math.abs(Math.round(s / 55)) % 2 === 0 ? 1 : -1;
      streetlights.push({
        x: roadPos + side * lampOffset,
        z: s,
        rotationY: side > 0 ? Math.PI : 0,
      });
      streetlights.push({
        x: s,
        z: roadPos + side * lampOffset,
        rotationY: side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
      });
    }
  }

  // Streetlights flanking both sides of the coastal causeway bridge
  for (let cx = causeway.startX + 20; cx <= causeway.endX - 18; cx += causeway.lampSpacing) {
    streetlights.push({
      x: cx,
      z: causeway.centerZ - causeway.halfWidth + 0.9,
      rotationY: -Math.PI * 0.5,
    });
    streetlights.push({
      x: cx,
      z: causeway.centerZ + causeway.halfWidth - 0.9,
      rotationY: Math.PI * 0.5,
    });
  }

  // Animated traffic signals at interior major intersections (skip Hub 04 exit corner so sign stays unobstructed)
  const sigOffset = ROAD_WIDTH * 0.5 + 1.2;
  for (const rx of [-480, -320, -160, 0, 160, 320, 480]) {
    const rxIdx = ROAD_COORDS.indexOf(rx);
    for (const rz of [-480, -320, -160, 0, 160, 320, 480]) {
      if (rx === 0 && rz === 160) continue;
      const rzIdx = ROAD_COORDS.indexOf(rz);
      // Signals face approaching Z-axis traffic and X-axis traffic synced to getTrafficLightState()
      trafficSignals.push({ x: rx - sigOffset, z: rz + sigOffset, rotationY: 0, axis: 'z', crossIdx: rzIdx });
      trafficSignals.push({ x: rx + sigOffset, z: rz - sigOffset, rotationY: Math.PI, axis: 'x', crossIdx: rxIdx });
    }
  }

  // Hero glowing billboards framing the main Central Avenue skyline sightline right from spawn
  billboards.push(
    { x: -17.5, y: 15, z: 95, rotationY: Math.PI / 2, width: 22, height: 6.8, style: 0 },
    { x: 17.5, y: 20, z: 58, rotationY: -Math.PI / 2, width: 20, height: 6.2, style: 1 },
    { x: -17.5, y: 18, z: -72, rotationY: Math.PI / 2, width: 22, height: 6.8, style: 2 },
    { x: 17.5, y: 16, z: -110, rotationY: -Math.PI / 2, width: 22, height: 6.8, style: 3 }
  );

  // Distant Harbor Gantry Cranes framing the northern waterfront horizon
  for (const cx of [-520, -360, -200, -40, 120, 280, 440, 560]) {
    harborCranes.push({
      x: cx,
      z: -672,
      rotationY: cx < 0 ? 0.15 : -0.15,
    });
  }

  // Build Central City Park across blocks (bx=2, bz=2) and (bx=3, bz=2)
  const parkBlocks: ParkBlockDef[] = [
    { minX: -143, maxX: -17, minZ: -143, maxZ: -17, cx: -80, cz: -80 },
    { minX: 17, maxX: 143, minZ: -143, maxZ: -17, cx: 80, cz: -80 },
  ];
  const pond = { x: -80, z: -80, radius: 19 };
  const plaza = { x: 80, z: -80, radius: 14 };
  const parkPaths: ParkDef['paths'] = [];
  const benches: ParkPropDef[] = [];
  const lanterns: { x: number; z: number }[] = [];
  const bushes: ParkPropDef[] = [];

  for (const pb of parkBlocks) {
    // Cross & diagonal winding stone walking paths
    parkPaths.push(
      { x: pb.cx, z: pb.cz, w: 6.5, d: pb.maxZ - pb.minZ + 6, rotY: 0 },
      { x: pb.cx, z: pb.cz, w: pb.maxX - pb.minX + 6, d: 6.5, rotY: 0 },
      { x: pb.cx, z: pb.cz, w: 4.5, d: 132, rotY: Math.PI * 0.25 },
      { x: pb.cx, z: pb.cz, w: 4.5, d: 132, rotY: -Math.PI * 0.25 }
    );

    // Park benches facing pond / plaza
    const ringR = pb.cx < 0 ? pond.radius + 5.5 : plaza.radius + 5.2;
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.35;
      benches.push({
        x: pb.cx + Math.cos(ang) * ringR,
        z: pb.cz + Math.sin(ang) * ringR,
        rotationY: -ang + Math.PI * 0.5,
        scale: 1.0,
      });
    }

    // Warm path lanterns along cardinal paths & center ring
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      lanterns.push({
        x: pb.cx + Math.cos(ang) * (ringR + 3.2),
        z: pb.cz + Math.sin(ang) * (ringR + 3.2),
      });
    }
    for (const off of [-48, 48]) {
      lanterns.push({ x: pb.cx + off, z: pb.cz - 4.8 });
      lanterns.push({ x: pb.cx + off, z: pb.cz + 4.8 });
      lanterns.push({ x: pb.cx - 4.8, z: pb.cz + off });
      lanterns.push({ x: pb.cx + 4.8, z: pb.cz + off });
    }

    // Lush shade trees & bushes filling the grass quadrants
    for (let t = 0; t < 26; t++) {
      const tx = pb.minX + 8 + rng() * (pb.maxX - pb.minX - 16);
      const tz = pb.minZ + 8 + rng() * (pb.maxZ - pb.minZ - 16);
      const distC = Math.hypot(tx - pb.cx, tz - pb.cz);
      const minClear = pb.cx < 0 ? pond.radius + 8 : plaza.radius + 8;
      if (distC < minClear) continue;
      if (Math.abs(tx - pb.cx) < 6.5 || Math.abs(tz - pb.cz) < 6.5) continue;
      trees.push({
        x: tx,
        z: tz,
        scale: 1.15 + rng() * 0.72,
        variant: rng() < 0.72 ? 0 : 1,
      });
    }

    for (let b = 0; b < 34; b++) {
      const bx = pb.minX + 6 + rng() * (pb.maxX - pb.minX - 12);
      const bz = pb.minZ + 6 + rng() * (pb.maxZ - pb.minZ - 12);
      const distC = Math.hypot(bx - pb.cx, bz - pb.cz);
      const minClear = pb.cx < 0 ? pond.radius + 3.5 : plaza.radius + 4.0;
      if (distC < minClear) continue;
      if (Math.abs(bx - pb.cx) < 5.0 || Math.abs(bz - pb.cz) < 5.0) continue;
      bushes.push({
        x: bx,
        z: bz,
        rotationY: rng() * Math.PI * 2,
        scale: 0.75 + rng() * 0.75,
      });
    }
  }

  // Slight stone fountain/pond collision guard so cars glide around pond center
  colliders.push({
    minX: pond.x - 4.2,
    maxX: pond.x + 4.2,
    minZ: pond.z - 4.2,
    maxZ: pond.z + 4.2,
    kind: 'pillar',
  });
  colliders.push({
    minX: plaza.x - 3.6,
    maxX: plaza.x + 3.6,
    minZ: plaza.z - 3.6,
    maxZ: plaza.z + 3.6,
    kind: 'pillar',
  });

  // Add coastal hill pines/palms along slopes (avoiding touge asphalt & overlook pad)
  for (let i = 0; i < 68; i++) {
    const hx = WEST_HILL_DEF.minX + 55 + rng() * (WEST_HILL_DEF.maxX - WEST_HILL_DEF.minX - 80);
    const hz = WEST_HILL_DEF.minZ + 55 + rng() * (WEST_HILL_DEF.maxZ - WEST_HILL_DEF.minZ - 110);
    const hy = sampleGroundHeight(hx, hz);
    if (hy < 0.8) continue;
    if (Math.hypot(hx - WEST_HILL_DEF.overlook.x, hz - WEST_HILL_DEF.overlook.z) < WEST_HILL_DEF.overlook.radius + 6) {
      continue;
    }
    if (nearestTougeSample(hx, hz).dist < TOUGE_HALF_WIDTH + 6.5) continue;
    palmTrees.push({
      x: hx,
      z: hz,
      scale: 0.9 + rng() * 0.52,
      rotationY: rng() * Math.PI * 2,
      lean: 0.05 + rng() * 0.14,
      groundY: hy - 0.15,
    });
  }

  // Curb-parked city cars lining wide avenues outside intersections (lived-in urban density)
  const parkedCars: ParkedCarDef[] = [];
  const parkedPalette = [0x475569, 0x1e293b, 0x991b1b, 0x1d4ed8, 0xd6d3d1, 0x0f766e, 0xa16207, 0x6b7280, 0xe2e8f0];
  const curbCarOff = ROAD_WIDTH * 0.5 - 1.95; // snugly parked against outer curb
  for (const road of [-480, -320, -160, 0, 160, 320, 480]) {
    for (let seg = 0; seg < ROAD_COORDS.length - 1; seg++) {
      const a = ROAD_COORDS[seg];
      const b = ROAD_COORDS[seg + 1];
      for (const frac of [0.27, 0.44, 0.62, 0.78]) {
        const s = a + (b - a) * frac;
        // Skip Garage Hub apron & mission marker zones
        if (Math.abs(road) < 1 && s > 165 && s < 252) continue;
        if (Math.abs(s) < 1 && Math.abs(road + 160) < 2) continue;
        if (Math.hypot(road - 184, s - 143) < 18 || Math.hypot(s - 184, road - 143) < 18) continue;

        if (rng() < 0.58) {
          const side = rng() < 0.5 ? 1 : -1;
          const roll = rng();
          const arch = roll < 0.56 ? 'sedan' : roll < 0.8 ? 'coupe' : 'van';
          parkedCars.push({
            x: road + side * curbCarOff,
            z: s,
            heading: side > 0 ? 0 : Math.PI,
            colorHex: parkedPalette[Math.floor(rng() * parkedPalette.length)],
            archetype: arch,
          });
        }
        if (rng() < 0.52) {
          const side = rng() < 0.5 ? 1 : -1;
          const roll = rng();
          const arch = roll < 0.56 ? 'sedan' : roll < 0.8 ? 'coupe' : 'van';
          parkedCars.push({
            x: s,
            z: road + side * curbCarOff,
            heading: side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5,
            colorHex: parkedPalette[Math.floor(rng() * parkedPalette.length)],
            archetype: arch,
          });
        }
      }
    }
  }

  // Real-life sidewalk props: bus stop shelters, cafe patio tables, fire hydrants, trash cans, news boxes
  const streetProps: StreetPropDef[] = [];
  const propOff = ROAD_WIDTH * 0.5 + 3.45;
  for (const road of [-480, -320, -160, 0, 160, 320, 480]) {
    for (let s = -570; s <= 570; s += 80) {
      let nearInt = false;
      for (const cross of ROAD_COORDS) {
        if (Math.abs(s - cross) < 28) {
          nearInt = true;
          break;
        }
      }
      if (nearInt) continue;
      if (Math.abs(road) < 1 && s > 168 && s < 252) continue;

      const side = (Math.abs(s + road) / 80) % 2 === 0 ? 1 : -1;
      const inPark = s >= -145 && s <= -15 && Math.abs(road) <= 15;
      if (!inPark) {
        const pick = rng();
        if (pick < 0.24) {
          streetProps.push({ x: road + side * propOff, z: s, rotationY: side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, kind: 'bus_stop' });
        } else if (pick < 0.48) {
          streetProps.push({ x: road + side * (propOff + 0.6), z: s, rotationY: 0, kind: 'cafe_table' });
        } else if (pick < 0.72) {
          streetProps.push({ x: road + side * (ROAD_WIDTH * 0.5 + 1.0), z: s, rotationY: 0, kind: 'hydrant' });
        } else {
          streetProps.push({ x: road + side * (ROAD_WIDTH * 0.5 + 1.8), z: s, rotationY: 0, kind: pick < 0.86 ? 'trash_can' : 'news_box' });
        }
      }
      // East-west sidewalk details
      const ewPick = rng();
      if (ewPick < 0.22) {
        streetProps.push({ x: s, z: road + side * propOff, rotationY: side > 0 ? 0 : Math.PI, kind: 'bus_stop' });
      } else if (ewPick < 0.45) {
        streetProps.push({ x: s, z: road + side * (ROAD_WIDTH * 0.5 + 1.0), rotationY: 0, kind: 'hydrant' });
      } else if (ewPick < 0.7) {
        streetProps.push({ x: s, z: road + side * (ROAD_WIDTH * 0.5 + 1.8), rotationY: 0, kind: 'trash_can' });
      } else {
        streetProps.push({ x: s, z: road + side * (propOff + 0.5), rotationY: Math.PI * 0.5, kind: 'cafe_table' });
      }
    }
  }

  // Elevated District 04 Metro Loop gliding above the inner 160m avenue ring
  const metroLoop: MetroLoopDef = {
    halfSize: 160,
    railY: 13.8,
    stations: [
      { name: 'Midtown West', x: -160, z: -80, rotY: Math.PI * 0.5 },
      { name: 'Park Plaza', x: 80, z: -160, rotY: 0 },
      { name: 'Bayfront East', x: 160, z: 80, rotY: Math.PI * 0.5 },
      { name: 'Hub Exchange', x: -80, z: 160, rotY: 0 },
    ],
  };

  const park: ParkDef = {
    blocks: parkBlocks,
    pond,
    plaza,
    paths: parkPaths,
    benches,
    lanterns,
    bushes,
  };

  return {
    islandHalfSize: ISLAND_HALF_SIZE,
    boundaryHalfSize: BOUNDARY_HALF_SIZE,
    roadCoords: ROAD_COORDS,
    roadWidth: ROAD_WIDTH,
    sidewalkWidth: SIDEWALK_WIDTH,
    spawn: SPAWN_POINT,
    garageCenter: GARAGE_CENTER,
    checkpoints: CHECKPOINTS,
    buildings,
    colliders,
    streetlights,
    trees,
    palmTrees,
    billboards,
    trafficSignals,
    harborCranes,
    causeway,
    beach,
    pier,
    beachProps,
    stormDrains,
    distantTowers,
    park,
    westHill: WEST_HILL_DEF,
    missionMarkers: MISSION_MARKERS,
    raceCheckpoints: RACE_CHECKPOINTS,
    parkedCars,
    streetProps,
    metroLoop,
  };
}

/**
 * Returns the nearest point on the road centerline grid and an aligned heading
 * pointing toward the target checkpoint when resetting with [R].
 */
export function findNearestRoadPoint(
  x: number,
  z: number,
  roadCoords: number[] = ROAD_COORDS,
  target?: Vec2
): { x: number; z: number; heading: number } {
  const maxRoad = roadCoords[roadCoords.length - 1];
  const minRoad = roadCoords[0];
  const clampCoord = (v: number) => Math.max(minRoad, Math.min(maxRoad, v));

  let bestXRoad = roadCoords[0];
  let bestXDist = Math.abs(x - roadCoords[0]);
  for (let i = 1; i < roadCoords.length; i++) {
    const d = Math.abs(x - roadCoords[i]);
    if (d < bestXDist) {
      bestXDist = d;
      bestXRoad = roadCoords[i];
    }
  }

  let bestZRoad = roadCoords[0];
  let bestZDist = Math.abs(z - roadCoords[0]);
  for (let i = 1; i < roadCoords.length; i++) {
    const d = Math.abs(z - roadCoords[i]);
    if (d < bestZDist) {
      bestZDist = d;
      bestZRoad = roadCoords[i];
    }
  }

  let outX: number;
  let outZ: number;
  let heading = 0;

  if (bestXDist <= bestZDist) {
    // Snap onto North-South road
    outX = bestXRoad;
    outZ = clampCoord(z);
    if (target) {
      heading = target.z <= outZ ? 0 : Math.PI;
    } else {
      heading = 0;
    }
  } else {
    // Snap onto East-West road
    outX = clampCoord(x);
    outZ = bestZRoad;
    if (target) {
      heading = target.x >= outX ? -Math.PI * 0.5 : Math.PI * 0.5;
    } else {
      heading = -Math.PI * 0.5;
    }
  }

  return { x: outX, z: outZ, heading };
}

export type SurfaceType = 'asphalt' | 'curb' | 'shoulder';

/**
 * Checks whether a point is on any asphalt road surface (used for subtle friction tuning / tests).
 */
export function isOnRoad(x: number, z: number, roadCoords: number[] = ROAD_COORDS, roadWidth = ROAD_WIDTH): boolean {
  const half = roadWidth * 0.5 + 1.0;
  for (const c of roadCoords) {
    if (Math.abs(x - c) <= half || Math.abs(z - c) <= half) {
      return true;
    }
  }
  return false;
}

/**
 * Classifies surface beneath a wheel or vehicle center for grip, rolling resistance,
 * and subtle curb rumble feedback.
 */
export function getSurfaceAt(
  x: number,
  z: number,
  roadCoords: number[] = ROAD_COORDS,
  roadWidth = ROAD_WIDTH
): SurfaceType {
  const halfAsphalt = roadWidth * 0.5 - 1.1; // 9.9m clean inner lanes
  const halfCurb = roadWidth * 0.5 + 1.0; // 12.0m curb / gutter / shoulder strip

  let minDist = Infinity;
  for (let i = 0; i < roadCoords.length; i++) {
    const dx = Math.abs(x - roadCoords[i]);
    const dz = Math.abs(z - roadCoords[i]);
    const d = dx < dz ? dx : dz;
    if (d < minDist) minDist = d;
  }

  if (minDist <= halfAsphalt) return 'asphalt';
  if (minDist <= halfCurb) return 'curb';
  return 'shoulder';
}
