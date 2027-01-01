import type { WorldConfig } from './worldData';

export interface PedestrianNpc {
  id: number;
  name: string;
  x: number;
  z: number;
  groundY: number;
  homeCoord: number; // fixed offset perpendicular to walking axis
  axis: 'x' | 'z';
  dir: 1 | -1;
  minPos: number;
  maxPos: number;
  speed: number;
  walkPhase: number;
  heading: number;
  dodgeOffset: number; // steps back toward building wall if a car rushes close
  pausedTimer: number;
  jacketHex: number;
  pantsHex: number;
  skinHex: number;
  heightScale: number;
  hasBag: boolean;
  dialogue: string[];
}

const NAMES = [
  'Marcus', 'Elena', 'Kenji', 'Nadia', 'Tomas', 'Sora',
  'Dario', 'Mina', 'Leo', 'Yuki', 'Owen', 'Clara',
  'Samir', 'Hana', 'Victor', 'Tess', 'Devon', 'Rina',
  'Mateo', 'Chloe', 'Aiden', 'Priya', 'Noah', 'Maya',
  'Lucas', 'Zoe', 'Rafael', 'Kira', 'Ben', 'Lina',
];

const JACKETS = [0x1e3a5f, 0x7c2d12, 0x1f4e46, 0x4c1d45, 0x475569, 0xb45309, 0x3f4e3c, 0x2563eb];
const PANTS = [0x111827, 0x1f2937, 0x334155, 0x27272a];
const SKINS = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];

const DIALOGUE_LINES: string[][] = [
  [
    'Clean E36! That Estoril Blue really shines under the sodium lamps.',
    'Keep off the curbs through Central Exchange—the bricks bite back.',
  ],
  [
    'Rain makes the bayfront loop slippery. Ease off the throttle before tipping in.',
    'Word is the midnight record on the 5-gate run is under two minutes.',
  ],
  [
    'That inline-6 echo off the glass towers never gets old.',
    'Watch the East Docklands intersection—vans love running late yellows.',
  ],
  [
    'Tap Shift right as you turn into a wide avenue if you want a clean clutch-kick.',
    'Try cycling the sky toggle if you want to see the skyline at golden hour.',
  ],
  [
    'Hub 04 used to be an old dockyard depot before the night club bought it.',
    'Don’t clip the seawall at North Harbor—there’s nothing but deep water past it.',
  ],
  [
    'The best drift line is right out of West Industrial back toward Central Ave.',
    'Heard a helicopter circling Downtown all night. Someone must be running loud.',
  ],
];

/**
 * Deterministically spawns 18 low-poly sidewalk NPCs patrolling safe sidewalk corridors
 * around Central Exchange, Garage Hub parks, and major District 04 boulevards.
 */
export function createPedestrians(world: WorldConfig, count = 60): PedestrianNpc[] {
  const npcs: PedestrianNpc[] = [];
  const halfRoad = world.roadWidth * 0.5;
  const swOffset = halfRoad + 2.8; // safely on raised sidewalk (curb at +12m, buildings at +17m+)

  const spots: { axis: 'x' | 'z'; road: number; side: 1 | -1; min: number; max: number; groundY?: number; fixedCoord?: number }[] = [
    // Near Hub 04 & Central Ave (easy to discover right after exiting the E36!)
    { axis: 'z', road: 0, side: -1, min: 174, max: 245 },
    { axis: 'z', road: 0, side: 1, min: 174, max: 245 },
    { axis: 'z', road: 0, side: -1, min: 22, max: 138 },
    { axis: 'z', road: 0, side: 1, min: 22, max: 138 },
    { axis: 'z', road: 0, side: -1, min: -138, max: -22 },
    { axis: 'z', road: 0, side: 1, min: -138, max: -22 },
    // Cross avenues around Central Exchange & Midtown
    { axis: 'x', road: 160, side: -1, min: -138, max: -22 },
    { axis: 'x', road: 160, side: 1, min: 22, max: 138 },
    { axis: 'x', road: 0, side: -1, min: 22, max: 138 },
    { axis: 'x', road: 0, side: 1, min: -138, max: -22 },
    { axis: 'x', road: 0, side: 1, min: 182, max: 298 },
    { axis: 'z', road: 160, side: -1, min: 22, max: 138 },
    { axis: 'z', road: 160, side: 1, min: -138, max: -22 },
    { axis: 'z', road: -160, side: 1, min: 22, max: 138 },
    { axis: 'z', road: -160, side: -1, min: -138, max: -22 },
    { axis: 'x', road: -160, side: -1, min: -138, max: -22 },
    { axis: 'x', road: -160, side: 1, min: 22, max: 138 },
    { axis: 'z', road: 320, side: -1, min: -138, max: -22 },
    // Busy Midtown & Brickell boulevards
    { axis: 'z', road: 320, side: 1, min: 22, max: 138 },
    { axis: 'z', road: 320, side: -1, min: 180, max: 295 },
    { axis: 'z', road: 160, side: -1, min: 180, max: 295 },
    { axis: 'z', road: -160, side: -1, min: 180, max: 295 },
    { axis: 'x', road: 320, side: -1, min: 22, max: 138 },
    { axis: 'x', road: 320, side: 1, min: -138, max: -22 },
    { axis: 'x', road: -320, side: -1, min: 22, max: 138 },
    { axis: 'x', road: -320, side: 1, min: -138, max: -22 },
    { axis: 'z', road: -320, side: 1, min: -138, max: -22 },
    { axis: 'z', road: -320, side: -1, min: 22, max: 138 },
    { axis: 'x', road: 160, side: -1, min: 185, max: 295 },
    { axis: 'x', road: -160, side: 1, min: 185, max: 295 },
    { axis: 'z', road: 0, side: -1, min: -295, max: -185 },
    { axis: 'z', road: 0, side: 1, min: -295, max: -185 },
    // Central Park strolling paths (west pond & east plaza)
    { axis: 'x', road: -80, side: -1, min: -130, max: -102, fixedCoord: -80, groundY: 0.28 },
    { axis: 'x', road: -80, side: 1, min: -58, max: -28, fixedCoord: -80, groundY: 0.28 },
    { axis: 'z', road: -80, side: -1, min: -130, max: -102, fixedCoord: -80, groundY: 0.28 },
    { axis: 'z', road: 80, side: 1, min: -130, max: -100, fixedCoord: 80, groundY: 0.28 },
    { axis: 'x', road: -80, side: -1, min: 26, max: 60, fixedCoord: -80, groundY: 0.28 },
    { axis: 'x', road: -80, side: 1, min: 98, max: 132, fixedCoord: -80, groundY: 0.28 },
    // Miami Beach boardwalk & golden sand strollers (aligned with expanded beach at x=912..1052)
    { axis: 'z', road: 0, side: 1, min: -220, max: -28, fixedCoord: 974, groundY: 0.0 },
    { axis: 'z', road: 0, side: -1, min: 28, max: 220, fixedCoord: 980, groundY: 0.0 },
    { axis: 'z', road: 0, side: 1, min: -160, max: -65, fixedCoord: 992, groundY: -0.14 },
    { axis: 'z', road: 0, side: -1, min: 40, max: 100, fixedCoord: 994, groundY: -0.14 },
    // Outer avenue crowds across expanded 9x9 metropolis
    { axis: 'z', road: 480, side: -1, min: -138, max: -22 },
    { axis: 'z', road: 480, side: 1, min: 22, max: 138 },
    { axis: 'z', road: 480, side: -1, min: 180, max: 295 },
    { axis: 'z', road: -480, side: -1, min: -138, max: -22 },
    { axis: 'z', road: -480, side: 1, min: 22, max: 138 },
    { axis: 'x', road: 480, side: -1, min: -138, max: -22 },
    { axis: 'x', road: 480, side: 1, min: 22, max: 138 },
    { axis: 'x', road: -480, side: -1, min: -138, max: -22 },
    { axis: 'x', road: -480, side: 1, min: 22, max: 138 },
    { axis: 'z', road: 160, side: 1, min: -455, max: -345 },
    { axis: 'z', road: -160, side: -1, min: -455, max: -345 },
    { axis: 'z', road: 320, side: 1, min: 345, max: 455 },
    { axis: 'x', road: 320, side: -1, min: 185, max: 295 },
    { axis: 'x', road: -320, side: 1, min: -295, max: -185 },
    { axis: 'x', road: 0, side: -1, min: 345, max: 455 },
    { axis: 'x', road: 0, side: 1, min: -455, max: -345 },
    // Boardwalk pier strollers
    { axis: 'x', road: 120, side: -1, min: 1048, max: 1126, fixedCoord: 116, groundY: 1.6 },
    { axis: 'x', road: 120, side: 1, min: 1048, max: 1126, fixedCoord: 124, groundY: 1.6 },
  ];

  for (let i = 0; i < Math.min(count, spots.length); i++) {
    const s = spots[i];
    const startT = 0.25 + ((i * 0.37) % 0.55);
    const along = s.min + (s.max - s.min) * startT;
    const homeCoord = s.fixedCoord !== undefined ? s.fixedCoord : s.road + s.side * swOffset;
    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;

    npcs.push({
      id: i,
      name: NAMES[i % NAMES.length],
      x: s.axis === 'x' ? along : homeCoord,
      z: s.axis === 'z' ? along : homeCoord,
      groundY: s.groundY ?? 0.22,
      homeCoord,
      axis: s.axis,
      dir,
      minPos: s.min,
      maxPos: s.max,
      speed: 1.2 + (i % 5) * 0.22,
      walkPhase: i * 1.1,
      heading: s.axis === 'z' ? (dir === 1 ? Math.PI : 0) : dir === 1 ? -Math.PI * 0.5 : Math.PI * 0.5,
      dodgeOffset: 0,
      pausedTimer: 0,
      jacketHex: JACKETS[i % JACKETS.length],
      pantsHex: PANTS[i % PANTS.length],
      skinHex: SKINS[i % SKINS.length],
      heightScale: 0.92 + ((i * 19) % 10) * 0.018,
      hasBag: i % 3 === 0,
      dialogue: DIALOGUE_LINES[i % DIALOGUE_LINES.length],
    });
  }

  return npcs;
}

/**
 * Advances walking NPCs along sidewalks. If a car speeds near them (< 9.5m),
 * they quickly step back toward the building wall until danger passes.
 */
export function stepPedestrians(
  npcs: PedestrianNpc[],
  dt: number,
  carX: number,
  carZ: number,
  carSpeedAbs: number,
  talkPauseId: number | null
): void {
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    if (npc.id === talkPauseId) {
      npc.pausedTimer = 0.35;
      continue;
    }

    const dx = npc.x - carX;
    const dz = npc.z - carZ;
    const dist = Math.hypot(dx, dz);

    // Step away from road edge if the E36 rushes or drifts close
    const danger = dist < 9.5 && carSpeedAbs > 4.0;
    const targetDodge = danger ? 1.85 : 0;
    npc.dodgeOffset += (targetDodge - npc.dodgeOffset) * (1 - Math.exp(-8 * dt));

    if (danger) {
      npc.pausedTimer = 0.6;
    } else if (npc.pausedTimer > 0) {
      npc.pausedTimer = Math.max(0, npc.pausedTimer - dt);
    }

    // Side away from road center (toward buildings)
    const sideSign =
      npc.axis === 'z'
        ? Math.sign(npc.homeCoord - Math.round(npc.homeCoord / 160) * 160) || 1
        : Math.sign(npc.homeCoord - Math.round(npc.homeCoord / 160) * 160) || 1;

    if (npc.pausedTimer <= 0) {
      npc.walkPhase += dt * npc.speed * 4.4;
      if (npc.axis === 'z') {
        npc.z += npc.dir * npc.speed * dt;
        if (npc.z > npc.maxPos) {
          npc.z = npc.maxPos;
          npc.dir = -1;
        } else if (npc.z < npc.minPos) {
          npc.z = npc.minPos;
          npc.dir = 1;
        }
        npc.heading = npc.dir === 1 ? Math.PI : 0;
        npc.x = npc.homeCoord + sideSign * npc.dodgeOffset;
      } else {
        npc.x += npc.dir * npc.speed * dt;
        if (npc.x > npc.maxPos) {
          npc.x = npc.maxPos;
          npc.dir = -1;
        } else if (npc.x < npc.minPos) {
          npc.x = npc.minPos;
          npc.dir = 1;
        }
        npc.heading = npc.dir === 1 ? -Math.PI * 0.5 : Math.PI * 0.5;
        npc.z = npc.homeCoord + sideSign * npc.dodgeOffset;
      }
    } else if (npc.axis === 'z') {
      npc.x = npc.homeCoord + sideSign * npc.dodgeOffset;
    } else {
      npc.z = npc.homeCoord + sideSign * npc.dodgeOffset;
    }
  }
}

export function findNearestNpc(
  npcs: PedestrianNpc[],
  px: number,
  pz: number,
  maxDist = 4.2
): PedestrianNpc | null {
  let best: PedestrianNpc | null = null;
  let bestD = maxDist;
  for (let i = 0; i < npcs.length; i++) {
    const d = Math.hypot(npcs[i].x - px, npcs[i].z - pz);
    if (d < bestD) {
      bestD = d;
      best = npcs[i];
    }
  }
  return best;
}
