import {
  GARAGE_CENTER,
  RACE_CHECKPOINTS,
  sampleGroundHeight,
  type AABB,
  type CheckpointDef,
  type MissionKind,
} from './worldData';

export interface RivalRacer {
  id: number;
  name: string;
  colorHex: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  maxSpeed: number;
  targetGate: number;
  finished: boolean;
  finishOrder: number;
  laneOffset: number;
}

export interface PoliceCruiser {
  id: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  active: boolean;
  sirenPhase: number;
}

export interface MissionBanner {
  title: string;
  subtitle: string;
  tone: 'passed' | 'wanted' | 'info';
  timer: number;
}

export interface MissionState {
  cash: number;
  wantedStars: number; // 0..2
  activeMission: MissionKind | null;
  // Street race state
  raceGateIndex: number;
  racePlace: number; // 1..3
  raceFinishedCount: number;
  rivals: RivalRacer[];
  // Robbery state
  robberyActive: boolean; // true while holding up (5s countdown)
  robberyTimer: number; // 0..5.0
  robberyDuration: number;
  robberyLootPending: number; // $1,500 carried while evading police to Garage
  // Delivery / Chop Shop state
  deliveryStolen: boolean; // player currently driving the rare coupe
  deliveryHealth: number; // 0..100
  rareCoupeParked: boolean;
  rareCoupeX: number;
  rareCoupeZ: number;
  rareCoupeHeading: number;
  // Police chase units + evasion/bust tension
  police: PoliceCruiser[];
  evadeTimer: number; // counts up to EVADE_DURATION when police are > 78m away
  bustTimer: number; // counts up to BUST_DURATION when pinned at low speed
  // Notification banner
  banner: MissionBanner | null;
  // Event flags consumed by engine audio/particles each tick
  lastEvent:
    | null
    | 'race_start'
    | 'race_gate'
    | 'race_finish'
    | 'robbery_start'
    | 'robbery_grabbed'
    | 'robbery_cancelled'
    | 'delivery_stolen'
    | 'mission_passed'
    | 'evaded'
    | 'busted';
}

export const ROBBERY_DURATION = 5.0;
export const ROBBERY_REWARD = 1500;
export const DELIVERY_REWARD = 1200;
export const RACE_REWARDS = [2000, 1000, 500];
export const GARAGE_DROP_RADIUS = 19;
export const EVADE_DURATION = 8.0;
export const EVADE_DISTANCE = 85;
export const BUST_DURATION = 3.0;
export const BUST_DISTANCE = 11.5;
export const BUST_FINE = 250;

export const RARE_COUPE_SPAWN = {
  x: 320,
  z: 320,
  heading: Math.PI * 0.5, // facing west along southern avenue
};

export function createInitialMissionState(): MissionState {
  return {
    cash: 0,
    wantedStars: 0,
    activeMission: null,
    raceGateIndex: 0,
    racePlace: 1,
    raceFinishedCount: 0,
    rivals: [],
    robberyActive: false,
    robberyTimer: 0,
    robberyDuration: ROBBERY_DURATION,
    robberyLootPending: 0,
    deliveryStolen: false,
    deliveryHealth: 100,
    rareCoupeParked: true,
    rareCoupeX: RARE_COUPE_SPAWN.x,
    rareCoupeZ: RARE_COUPE_SPAWN.z,
    rareCoupeHeading: RARE_COUPE_SPAWN.heading,
    police: [],
    evadeTimer: 0,
    bustTimer: 0,
    banner: null,
    lastEvent: null,
  };
}

export function startStreetRace(state: MissionState, startX = -160, startZ = 0): MissionState {
  const rivals: RivalRacer[] = [
    {
      id: 0,
      name: 'Viper',
      colorHex: 0xef4444, // crimson rival coupe
      x: startX - 6,
      y: sampleGroundHeight(startX - 6, startZ - 4.2),
      z: startZ - 4.2,
      heading: Math.PI * 0.5, // facing west (-X)
      speed: 8,
      maxSpeed: 42,
      targetGate: 0,
      finished: false,
      finishOrder: 0,
      laneOffset: -2.8,
    },
    {
      id: 1,
      name: 'DriftKing',
      colorHex: 0xa3e635, // acid lime rival coupe
      x: startX - 8,
      y: sampleGroundHeight(startX - 8, startZ + 4.2),
      z: startZ + 4.2,
      heading: Math.PI * 0.5,
      speed: 7.5,
      maxSpeed: 39.5,
      targetGate: 0,
      finished: false,
      finishOrder: 0,
      laneOffset: 2.8,
    },
  ];
  return {
    ...state,
    activeMission: 'race',
    raceGateIndex: 0,
    racePlace: 1,
    raceFinishedCount: 0,
    rivals,
    robberyActive: false,
    robberyTimer: 0,
    banner: {
      title: 'TOUGE SPRINT',
      subtitle: 'Race 2 rivals up the west coastal hill to the Overlook',
      tone: 'info',
      timer: 3.0,
    },
    lastEvent: 'race_start',
  };
}

export function startStoreRobbery(state: MissionState): MissionState {
  if (state.activeMission === 'robbery' || state.robberyActive || state.wantedStars > 0) {
    return state;
  }
  return {
    ...state,
    activeMission: 'robbery',
    robberyActive: true,
    robberyTimer: 0,
    robberyLootPending: 0,
    banner: {
      title: 'HOLD-UP IN PROGRESS',
      subtitle: 'Stay inside the marker for 5 seconds',
      tone: 'wanted',
      timer: 2.6,
    },
    lastEvent: 'robbery_start',
  };
}

export function startCarDelivery(state: MissionState): MissionState {
  if (state.activeMission !== null || !state.rareCoupeParked) {
    return state;
  }
  return {
    ...state,
    activeMission: 'delivery',
    deliveryStolen: true,
    deliveryHealth: 100,
    rareCoupeParked: false,
    banner: {
      title: 'CHOP SHOP BOOST',
      subtitle: 'Deliver the coupe clean to HUB 04 · GARAGE for $1,200',
      tone: 'info',
      timer: 3.2,
    },
    lastEvent: 'delivery_stolen',
  };
}

export function applyDeliveryDamage(state: MissionState, impulse: number): MissionState {
  if (state.activeMission !== 'delivery' || !state.deliveryStolen || impulse <= 0.1) {
    return state;
  }
  const loss = Math.min(28, Math.round(impulse * 24));
  return {
    ...state,
    deliveryHealth: Math.max(10, state.deliveryHealth - loss),
  };
}

export function computeDeliveryPayout(healthPct: number): number {
  const factor = Math.max(0.25, Math.min(1, healthPct / 100));
  return Math.round((DELIVERY_REWARD * factor) / 10) * 10;
}

function spawnPoliceCruisers(playerX: number, playerZ: number): PoliceCruiser[] {
  const offsets = [
    { dx: 52, dz: 14 },
    { dx: -16, dz: -56 },
  ];
  return offsets.map((off, idx) => {
    const px = Math.max(-460, Math.min(460, playerX + off.dx));
    const pz = Math.max(-460, Math.min(460, playerZ + off.dz));
    return {
      id: idx,
      x: px,
      y: sampleGroundHeight(px, pz),
      z: pz,
      heading: Math.atan2(-(playerX - px), -(playerZ - pz)),
      speed: 22,
      active: true,
      sirenPhase: idx * Math.PI,
    };
  });
}

function resolveAiBuildingCollisions(
  x: number,
  z: number,
  heading: number,
  radius: number,
  colliders?: AABB[]
): { x: number; z: number; heading: number; hit: boolean } {
  if (!colliders || colliders.length === 0) return { x, z, heading, hit: false };
  let ox = x;
  let oz = z;
  let oh = heading;
  let hit = false;
  const rSq = radius * radius;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (ox + radius < b.minX || ox - radius > b.maxX || oz + radius < b.minZ || oz - radius > b.maxZ) {
      continue;
    }
    const cx = Math.max(b.minX, Math.min(ox, b.maxX));
    const cz = Math.max(b.minZ, Math.min(oz, b.maxZ));
    const dx = ox - cx;
    const dz = oz - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq < rSq) {
      hit = true;
      let nx = 0;
      let nz = 0;
      let pen = 0;
      if (dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        nx = dx / d;
        nz = dz / d;
        pen = radius - d;
      } else {
        nx = 1;
        pen = radius;
      }
      ox += nx * pen;
      oz += nz * pen;
      // Nudge AI heading gently tangent to the wall so it skirts corners instead of pinning
      const tangHeading = Math.atan2(-nz, nx);
      oh = oh + (tangHeading - oh) * 0.2;
    }
  }
  return { x: ox, z: oz, heading: oh, hit };
}

export function stepMissions(
  state: MissionState,
  dt: number,
  playerX: number,
  playerZ: number,
  onFoot: boolean,
  robberyMarkerPos: { x: number; z: number },
  raceGates: CheckpointDef[] = RACE_CHECKPOINTS,
  colliders?: AABB[],
  playerSpeedAbs = 12
): MissionState {
  let next: MissionState = {
    ...state,
    lastEvent: null,
    banner: state.banner
      ? state.banner.timer - dt > 0
        ? { ...state.banner, timer: state.banner.timer - dt }
        : null
      : null,
  };

  // -------------------------------------------------------------------------
  // 1. Convenience Store Robbery (5s timer -> $1,500 pending + 2 Wanted Stars)
  // -------------------------------------------------------------------------
  if (next.robberyActive) {
    const distStore = Math.hypot(playerX - robberyMarkerPos.x, playerZ - robberyMarkerPos.z);
    if (!onFoot || distStore > 7.5) {
      next.robberyActive = false;
      next.robberyTimer = 0;
      next.activeMission = null;
      next.banner = {
        title: 'HOLD-UP ABORTED',
        subtitle: 'Stay inside the red marker on foot',
        tone: 'info',
        timer: 2.2,
      };
      next.lastEvent = 'robbery_cancelled';
    } else {
      next.robberyTimer += dt;
      if (next.robberyTimer >= next.robberyDuration) {
        next.robberyActive = false;
        next.robberyTimer = next.robberyDuration;
        next.robberyLootPending = ROBBERY_REWARD;
        next.wantedStars = 2;
        next.police = spawnPoliceCruisers(playerX, playerZ);
        next.banner = {
          title: 'CASH GRABBED · $1,500',
          subtitle: '2 WANTED STARS — Escape to HUB 04 · GARAGE!',
          tone: 'wanted',
          timer: 4.0,
        };
        next.lastEvent = 'robbery_grabbed';
      }
    }
  }

  // Return to Garage Hub to clear Heat & bank robbery loot
  if (next.activeMission === 'robbery' && next.robberyLootPending > 0 && next.wantedStars > 0) {
    const distGarage = Math.hypot(playerX - GARAGE_CENTER.x, playerZ - GARAGE_CENTER.z);
    if (distGarage <= GARAGE_DROP_RADIUS) {
      const reward = next.robberyLootPending;
      next.cash += reward;
      next.wantedStars = 0;
      next.robberyLootPending = 0;
      next.robberyTimer = 0;
      next.evadeTimer = 0;
      next.bustTimer = 0;
      next.activeMission = null;
      next.police = [];
      next.banner = {
        title: 'MISSION PASSED',
        subtitle: `+$${reward.toLocaleString()} · Heat Cleared at Garage`,
        tone: 'passed',
        timer: 4.0,
      };
      next.lastEvent = 'mission_passed';
    }
  }

  // -------------------------------------------------------------------------
  // 2. Car Delivery / Chop Shop (return rare coupe to Garage Hub)
  // -------------------------------------------------------------------------
  if (next.activeMission === 'delivery' && next.deliveryStolen && !onFoot) {
    const distGarage = Math.hypot(playerX - GARAGE_CENTER.x, playerZ - GARAGE_CENTER.z);
    if (distGarage <= GARAGE_DROP_RADIUS) {
      const payout = computeDeliveryPayout(next.deliveryHealth);
      next.cash += payout;
      next.deliveryStolen = false;
      next.activeMission = null;
      next.rareCoupeParked = true;
      next.rareCoupeX = RARE_COUPE_SPAWN.x;
      next.rareCoupeZ = RARE_COUPE_SPAWN.z;
      next.rareCoupeHeading = RARE_COUPE_SPAWN.heading;
      next.banner = {
        title: 'MISSION PASSED',
        subtitle: `+$${payout.toLocaleString()} · Coupe Delivered (${next.deliveryHealth}% intact)`,
        tone: 'passed',
        timer: 4.0,
      };
      next.lastEvent = 'mission_passed';
    }
  }

  // -------------------------------------------------------------------------
  // 3. Street Race (2 aggressive rival coupes + 5 gates climbing west hill)
  // -------------------------------------------------------------------------
  if (next.activeMission === 'race' && raceGates.length > 0) {
    let finishedCount = next.raceFinishedCount;
    const rivals: RivalRacer[] = next.rivals.map((r) => {
      if (r.finished) return r;
      const gate = raceGates[Math.min(raceGates.length - 1, r.targetGate)];
      const gx = gate.x + (r.targetGate < raceGates.length - 1 ? 0 : r.laneOffset * 0.5);
      const gz = gate.z + (r.targetGate < raceGates.length - 1 ? r.laneOffset : 0);
      const dx = gx - r.x;
      const dz = gz - r.z;
      const dist = Math.hypot(dx, dz) || 1;
      const desiredHeading = Math.atan2(-dx, -dz);

      // Smooth heading steer toward gate
      let diff = desiredHeading - r.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turn = Math.max(-2.6 * dt, Math.min(2.6 * dt, diff));
      const heading = r.heading + turn;

      // Rubber-banding / corner slowdown so races stay intense & fair
      const cornerFactor = Math.max(0.55, 1 - Math.abs(diff) * 0.55);
      const targetSpd = r.maxSpeed * cornerFactor;
      const speed = r.speed + (targetSpd - r.speed) * (1 - Math.exp(-2.8 * dt));
      const rawX = r.x + -Math.sin(heading) * speed * dt;
      const rawZ = r.z + -Math.cos(heading) * speed * dt;
      const col = resolveAiBuildingCollisions(rawX, rawZ, heading, 2.0, colliders);
      const nx = col.x;
      const nz = col.z;
      const ny = sampleGroundHeight(nx, nz);

      let targetGate = r.targetGate;
      let finished = false;
      let finishOrder = r.finishOrder;
      if (dist < gate.radius + 2.5) {
        targetGate++;
        if (targetGate >= raceGates.length) {
          finished = true;
          finishedCount++;
          finishOrder = finishedCount;
        }
      }

      return {
        ...r,
        x: nx,
        y: ny,
        z: nz,
        heading: col.heading,
        speed: col.hit ? speed * 0.72 : speed,
        targetGate,
        finished,
        finishOrder,
      };
    });

    next.rivals = rivals;
    next.raceFinishedCount = finishedCount;

    // Live player race position estimate
    const pGate = raceGates[Math.min(raceGates.length - 1, next.raceGateIndex)];
    const pDist = Math.hypot(playerX - pGate.x, playerZ - pGate.z);
    const pScore = next.raceGateIndex * 10000 - pDist;
    let ahead = 0;
    for (const r of rivals) {
      if (r.finished) {
        ahead++;
      } else {
        const rg = raceGates[Math.min(raceGates.length - 1, r.targetGate)];
        const rd = Math.hypot(r.x - rg.x, r.z - rg.z);
        const rScore = r.targetGate * 10000 - rd;
        if (rScore > pScore) ahead++;
      }
    }
    next.racePlace = 1 + ahead;

    // Advance player gate check
    if (pDist <= pGate.radius + 3.0) {
      next.raceGateIndex++;
      if (next.raceGateIndex >= raceGates.length) {
        const place = Math.min(3, Math.max(1, 1 + finishedCount));
        const reward = RACE_REWARDS[place - 1] ?? 500;
        const suffix = place === 1 ? '1ST PLACE' : place === 2 ? '2ND PLACE' : '3RD PLACE';
        next.cash += reward;
        next.activeMission = null;
        next.rivals = [];
        next.raceGateIndex = 0;
        next.raceFinishedCount = 0;
        next.banner = {
          title: 'MISSION PASSED',
          subtitle: `+$${reward.toLocaleString()} · ${suffix} · Touge Sprint`,
          tone: 'passed',
          timer: 4.2,
        };
        next.lastEvent = 'race_finish';
      } else {
        next.lastEvent = 'race_gate';
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4. Police Chase AI (pursue player while Wanted Stars > 0)
  // -------------------------------------------------------------------------
  if (next.wantedStars > 0 && next.police.length > 0) {
    next.police = next.police.map((cop, idx) => {
      if (!cop.active) return cop;
      // Offset flanks so cruisers try to box player in instead of stacking
      const targetOffX = idx === 0 ? -3.0 : 3.0;
      const dx = playerX + targetOffX - cop.x;
      const dz = playerZ - cop.z;
      const dist = Math.hypot(dx, dz) || 1;
      const desiredHeading = Math.atan2(-dx, -dz);
      let diff = desiredHeading - cop.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turn = Math.max(-3.1 * dt, Math.min(3.1 * dt, diff));
      const heading = cop.heading + turn;

      // Aggressive pursuit speed when far; brake to box player in when pinning them at low speed
      const desiredSpd =
        dist < 7.5 && playerSpeedAbs < 6.5
          ? 0
          : dist > 9
          ? dist > 60
            ? 44
            : 34
          : 12;
      const speed = cop.speed + (desiredSpd - cop.speed) * (1 - Math.exp(-3.0 * dt));
      const rawX = Math.max(-490, Math.min(490, cop.x + -Math.sin(heading) * speed * dt));
      const rawZ = Math.max(-490, Math.min(490, cop.z + -Math.cos(heading) * speed * dt));
      const col = resolveAiBuildingCollisions(rawX, rawZ, heading, 2.1, colliders);
      const nx = col.x;
      const nz = col.z;
      const ny = sampleGroundHeight(nx, nz);

      return {
        ...cop,
        x: nx,
        y: ny,
        z: nz,
        heading: col.heading,
        speed: col.hit ? speed * 0.65 : speed,
        sirenPhase: cop.sirenPhase + dt * 11,
      };
    });

    // Real-life police chase resolution: lose them by distance OR get busted if pinned!
    const nearestCop = getNearestPoliceDist(next, playerX, playerZ);
    if (nearestCop > EVADE_DISTANCE) {
      next.evadeTimer = Math.min(EVADE_DURATION, next.evadeTimer + dt);
      next.bustTimer = Math.max(0, next.bustTimer - dt * 1.5);
      if (next.evadeTimer >= EVADE_DURATION) {
        const reward = next.robberyLootPending;
        next.cash += reward;
        next.wantedStars = 0;
        next.robberyLootPending = 0;
        next.robberyTimer = 0;
        next.evadeTimer = 0;
        next.bustTimer = 0;
        next.activeMission = null;
        next.police = [];
        next.banner = {
          title: 'HEAT EVADED',
          subtitle: reward > 0 ? `+$${reward.toLocaleString()} · Escaped Police Pursuit` : 'Police lost your trail',
          tone: 'passed',
          timer: 4.0,
        };
        next.lastEvent = 'evaded';
      }
    } else if (nearestCop < BUST_DISTANCE && playerSpeedAbs < 6.5) {
      next.bustTimer = Math.min(BUST_DURATION, next.bustTimer + dt);
      next.evadeTimer = Math.max(0, next.evadeTimer - dt * 2.0);
      if (next.bustTimer >= BUST_DURATION) {
        const fine = Math.min(next.cash, BUST_FINE);
        next.cash -= fine;
        next.wantedStars = 0;
        next.robberyLootPending = 0;
        next.robberyTimer = 0;
        next.evadeTimer = 0;
        next.bustTimer = 0;
        next.activeMission = null;
        next.police = [];
        next.banner = {
          title: 'BUSTED',
          subtitle: fine > 0 ? `-$${fine} Fine · Loot Confiscated` : 'Caught by District 04 PD',
          tone: 'wanted',
          timer: 4.2,
        };
        next.lastEvent = 'busted';
      }
    } else {
      next.evadeTimer = Math.max(0, next.evadeTimer - dt * 0.75);
      next.bustTimer = Math.max(0, next.bustTimer - dt * 1.2);
    }
  }

  return next;
}

export function getNearestPoliceDist(state: MissionState, x: number, z: number): number {
  let minD = Infinity;
  for (const cop of state.police) {
    if (!cop.active) continue;
    const d = Math.hypot(cop.x - x, cop.z - z);
    if (d < minD) minD = d;
  }
  return minD;
}
