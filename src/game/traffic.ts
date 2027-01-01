import { getTrafficLightState, type WorldConfig } from './worldData';

export type TrafficArchetype = 'sedan' | 'van' | 'coupe' | 'taxi' | 'bus';

export interface TrafficCar {
  x: number;
  z: number;
  vx: number;
  vz: number;
  axis: 'x' | 'z'; // travelling along East-West (x) or North-South (z)
  dir: 1 | -1;
  roadCoord: number; // fixed lane center coordinate on orthogonal axis
  speed: number; // current m/s along heading
  cruiseSpeed: number; // target open-road m/s
  heading: number; // 0 = -Z, CCW positive
  angularVelocity: number; // rad/s when knocked or recovering
  pitch: number; // suspension brake-dive / accel-squat radians
  roll: number; // cornering/impact roll radians
  wheelSpin: number; // accumulated radians for spinning wheels
  steerAngle: number; // front wheel angle for lane recovery
  mass: number; // kg (affects real momentum-exchange collisions!)
  hitTimer: number; // >0 while sliding/recovering from player ram
  colorHex: number;
  archetype: TrafficArchetype;
  length: number;
  width: number;
  height: number;
  isBraking: boolean;
  honkCooldown: number;
}

const LANE_OFFSET = 5.4; // right-hand traffic lane offset on 24m-wide avenues (clear of curb-parked cars)
const PALETTE = [0x64748b, 0x334155, 0x9a3412, 0x1e40af, 0x3f6212, 0x9ca3af, 0x6b21a8, 0x18181b, 0xd6d3d1, 0x0f766e, 0xe2e8f0, 0xbe123c, 0xf8fafc];

/**
 * Spawns deterministic ambient city traffic with distinct sedans, vans, coupes,
 * yellow taxis, and full-length metro buses cruising right-hand lanes across the 9x9 grid.
 */
export function createTrafficCars(world: WorldConfig, count = 64): TrafficCar[] {
  const cars: TrafficCar[] = [];
  const roads = world.roadCoords;
  const maxSpan = roads[roads.length - 1] - 12;

  let seed = 9001337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    const axis: 'x' | 'z' = i % 2 === 0 ? 'z' : 'x';
    const dir: 1 | -1 = rand() < 0.5 ? 1 : -1;
    const roadCoord = roads[Math.floor(rand() * roads.length)];

    let x = 0;
    let z = 0;
    let heading = 0;

    if (axis === 'z') {
      x = roadCoord + (dir === 1 ? -LANE_OFFSET : LANE_OFFSET);
      z = (rand() * 2 - 1) * maxSpan;
      if (Math.abs(roadCoord) < 1 && z > 110 && z < 265) {
        z = -180 - rand() * 140;
      }
      heading = dir === 1 ? Math.PI : 0;
    } else {
      z = roadCoord + (dir === 1 ? LANE_OFFSET : -LANE_OFFSET);
      x = (rand() * 2 - 1) * maxSpan;
      if (Math.abs(z - 160) < 18 && Math.abs(x) < 90) {
        x = 220 + rand() * 180;
      }
      heading = dir === 1 ? -Math.PI * 0.5 : Math.PI * 0.5;
    }

    const roll = i % 10;
    const archetype: TrafficArchetype =
      roll === 0 || roll === 5 || roll === 8
        ? 'sedan'
        : roll === 1 || roll === 6
        ? 'van'
        : roll === 2 || roll === 7
        ? 'coupe'
        : roll === 3 || roll === 9
        ? 'taxi'
        : 'bus';
    const cruiseSpeed =
      archetype === 'bus'
        ? 9.5 + rand() * 3.5
        : archetype === 'van'
        ? 11 + rand() * 5
        : archetype === 'coupe'
        ? 17 + rand() * 8
        : archetype === 'taxi'
        ? 15 + rand() * 6
        : 13 + rand() * 7;
    const colorHex =
      archetype === 'taxi'
        ? 0xfacc15 // classic yellow cab
        : archetype === 'bus'
        ? i % 8 === 4
          ? 0x0284c7 // coastal cyan transit bus
          : 0xe2e8f0
        : PALETTE[i % PALETTE.length];

    const mass =
      archetype === 'bus'
        ? 9500
        : archetype === 'van'
        ? 2400
        : archetype === 'coupe'
        ? 1300
        : 1480;

    cars.push({
      x,
      z,
      vx: -Math.sin(heading) * cruiseSpeed,
      vz: -Math.cos(heading) * cruiseSpeed,
      axis,
      dir,
      roadCoord,
      speed: cruiseSpeed,
      cruiseSpeed,
      heading,
      angularVelocity: 0,
      pitch: 0,
      roll: 0,
      wheelSpin: 0,
      steerAngle: 0,
      mass,
      hitTimer: 0,
      colorHex,
      archetype,
      length:
        archetype === 'bus'
          ? 9.6
          : archetype === 'van'
          ? 5.1
          : archetype === 'coupe'
          ? 4.15
          : 4.55,
      width:
        archetype === 'bus'
          ? 2.48
          : archetype === 'van'
          ? 2.08
          : archetype === 'coupe'
          ? 1.88
          : 1.9,
      height:
        archetype === 'bus'
          ? 2.85
          : archetype === 'van'
          ? 2.02
          : archetype === 'coupe'
          ? 1.28
          : 1.48,
      isBraking: false,
      honkCooldown: 0,
    });
  }

  return cars;
}

/**
 * Returns true if the traffic light governing `axis` at intersection `crossIdx` is red.
 */
function isRedLightForCar(elapsed: number, axis: 'x' | 'z', crossIdx: number): boolean {
  return getTrafficLightState(elapsed, crossIdx, axis) === 'red';
}

/**
 * Advances city traffic with real vehicle physics:
 * - Red-light braking with realistic suspension nose-dive pitch
 * - Spinning wheels synced to real velocity
 * - Real mass-based momentum exchange on player rams (coupes spin out, buses barely flinch!)
 * - Post-impact sliding, friction decay, and gradual steering recovery back into lane
 * - Car-to-car bump resolution & polite honking
 */
export function stepTraffic(
  cars: TrafficCar[],
  dt: number,
  world: WorldConfig,
  playerX: number,
  playerZ: number,
  elapsed = 0,
  playerVx = 0,
  playerVz = 0,
  playerMass = 1420
): { hit: boolean; pushX: number; pushZ: number; hitStrength: number; honk: boolean; impulseVx: number; impulseVz: number } {
  const maxSpan = world.roadCoords[world.roadCoords.length - 1] - 8;
  const maxOuterIdx = Math.abs(world.roadCoords[world.roadCoords.length - 1]);
  let hit = false;
  let pushX = 0;
  let pushZ = 0;
  let hitStrength = 0;
  let impulseVx = 0;
  let impulseVz = 0;
  let honk = false;

  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (c.honkCooldown > 0) c.honkCooldown = Math.max(0, c.honkCooldown - dt);

    const prevSpeed = c.speed;
    const laneTargetCoord =
      c.axis === 'z'
        ? c.roadCoord + (c.dir === 1 ? -LANE_OFFSET : LANE_OFFSET)
        : c.roadCoord + (c.dir === 1 ? LANE_OFFSET : -LANE_OFFSET);
    const laneTargetHeading =
      c.axis === 'z'
        ? c.dir === 1
          ? Math.PI
          : 0
        : c.dir === 1
        ? -Math.PI * 0.5
        : Math.PI * 0.5;

    if (c.hitTimer > 0) {
      // Real physics coast/slide phase after being rammed!
      c.hitTimer = Math.max(0, c.hitTimer - dt);
      const drag = Math.exp(-2.8 * dt);
      c.vx *= drag;
      c.vz *= drag;
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      c.angularVelocity *= Math.exp(-3.4 * dt);
      c.heading += c.angularVelocity * dt;
      const fwdX = -Math.sin(c.heading);
      const fwdZ = -Math.cos(c.heading);
      c.speed = c.vx * fwdX + c.vz * fwdZ;
      c.isBraking = true;
      c.pitch += (-0.045 - c.pitch) * (1 - Math.exp(-10 * dt));
      c.roll += (Math.max(-0.12, Math.min(0.12, c.angularVelocity * 0.08)) - c.roll) * (1 - Math.exp(-8 * dt));
      c.steerAngle *= Math.exp(-6 * dt);
      c.wheelSpin += (c.speed / 0.34) * dt;
      // Clamp inside island boundary so rammed cars never fall into ocean
      c.x = Math.max(-maxOuterIdx - 8, Math.min(maxOuterIdx + 8, c.x));
      c.z = Math.max(-maxOuterIdx - 8, Math.min(maxOuterIdx + 8, c.z));
    } else {
      let mustStop = false;
      let shouldHonk = false;

      // 1. Check upcoming red traffic signal line (stops cleanly behind crosswalk)
      for (let rIdx = 0; rIdx < world.roadCoords.length; rIdx++) {
        const cross = world.roadCoords[rIdx];
        if (Math.abs(cross) > maxOuterIdx - 120) continue; // outer coastal loop has free flow
        const ahead = c.axis === 'z' ? (cross - c.z) * c.dir : (cross - c.x) * c.dir;
        if (ahead > 14 && ahead < 26 && isRedLightForCar(elapsed, c.axis, rIdx)) {
          mustStop = true;
          break;
        }
      }

      // 2. Check if another traffic car is directly ahead in the same lane (respecting bus length)
      for (let j = 0; j < cars.length; j++) {
        if (i === j) continue;
        const o = cars[j];
        if (o.axis !== c.axis || o.dir !== c.dir || Math.abs(o.roadCoord - c.roadCoord) > 2) continue;
        const ahead = c.axis === 'z' ? (o.z - c.z) * c.dir : (o.x - c.x) * c.dir;
        const safeGap = (c.length + o.length) * 0.5 + 8.5;
        if (ahead > 0 && ahead < safeGap) {
          mustStop = true;
          break;
        }
      }

      // 3. Player avoidance & polite horn when blocking lane or drifting close across path
      const pDx = playerX - c.x;
      const pDz = playerZ - c.z;
      const pAhead = c.axis === 'z' ? pDz * c.dir : pDx * c.dir;
      const pSide = c.axis === 'z' ? Math.abs(pDx) : Math.abs(pDz);
      if (pAhead > 2.5 && pAhead < 19 && pSide < 3.6) {
        mustStop = true;
        if (pAhead < 15 && c.honkCooldown <= 0) {
          shouldHonk = true;
          c.honkCooldown = 3.2;
        }
      } else if (Math.hypot(pDx, pDz) < 7.2 && c.honkCooldown <= 0 && c.speed > 5) {
        shouldHonk = true;
        c.honkCooldown = 4.0;
      }
      if (shouldHonk) honk = true;

      const targetSpeed = mustStop ? 0 : c.cruiseSpeed;
      const accelRate = mustStop ? 16.5 : 5.8;
      if (c.speed < targetSpeed) {
        c.speed = Math.min(targetSpeed, c.speed + accelRate * dt);
      } else {
        c.speed = Math.max(targetSpeed, c.speed - accelRate * dt);
      }
      c.isBraking = mustStop || c.speed < prevSpeed - 0.04 || c.speed < 0.8;

      // Smoothly steer heading & lateral offset back into home lane after any earlier knock
      let hDiff = laneTargetHeading - c.heading;
      while (hDiff > Math.PI) hDiff -= Math.PI * 2;
      while (hDiff < -Math.PI) hDiff += Math.PI * 2;
      const steerFix = Math.max(-0.35, Math.min(0.35, hDiff * 1.4));
      c.steerAngle += (steerFix - c.steerAngle) * (1 - Math.exp(-8 * dt));
      c.heading += Math.max(-2.6 * dt, Math.min(2.6 * dt, hDiff * 3.8 * dt));
      c.angularVelocity *= Math.exp(-8 * dt);

      const fwdX = -Math.sin(c.heading);
      const fwdZ = -Math.cos(c.heading);
      c.vx = fwdX * c.speed;
      c.vz = fwdZ * c.speed;
      c.x += c.vx * dt;
      c.z += c.vz * dt;

      // Gently pull lateral drift back into lane center
      if (c.axis === 'z') {
        c.x += (laneTargetCoord - c.x) * (1 - Math.exp(-2.8 * dt));
        if (c.z > maxSpan) c.z = -maxSpan;
        else if (c.z < -maxSpan) c.z = maxSpan;
      } else {
        c.z += (laneTargetCoord - c.z) * (1 - Math.exp(-2.8 * dt));
        if (c.x > maxSpan) c.x = -maxSpan;
        else if (c.x < -maxSpan) c.x = maxSpan;
      }

      // Realistic suspension nose-dive on braking / squat on accelerating
      const accel = dt > 0.001 ? (c.speed - prevSpeed) / dt : 0;
      const targetPitch = Math.max(-0.045, Math.min(0.032, accel * 0.0028));
      c.pitch += (targetPitch - c.pitch) * (1 - Math.exp(-10 * dt));
      c.roll *= Math.exp(-8 * dt);
      c.wheelSpin += (c.speed / 0.34) * dt;
    }

    // 4. Car-to-car momentum bump check (so knocked cars bounce off other traffic!)
    if (c.hitTimer > 0) {
      for (let j = i + 1; j < cars.length; j++) {
        const o = cars[j];
        const dx = o.x - c.x;
        const dz = o.z - c.z;
        const minC = (c.length + o.length) * 0.42;
        const dSq = dx * dx + dz * dz;
        if (dSq < minC * minC && dSq > 0.001) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const nz = dz / d;
          const ov = (minC - d) * 0.5;
          c.x -= nx * ov;
          c.z -= nz * ov;
          o.x += nx * ov;
          o.z += nz * ov;
          o.hitTimer = Math.max(o.hitTimer, 1.0);
          o.vx += c.vx * 0.35;
          o.vz += c.vz * 0.35;
          c.vx *= 0.65;
          c.vz *= 0.65;
        }
      }
    }

    // 5. Real mass-based elastic collision & spin impulse with player BMW E36!
    const pDx = playerX - c.x;
    const pDz = playerZ - c.z;
    const distSq = pDx * pDx + pDz * pDz;
    const minDist = c.archetype === 'bus' ? 4.4 : 3.55;
    if (distSq < minDist * minDist && distSq > 0.001) {
      const dist = Math.sqrt(distSq);
      const nx = pDx / dist;
      const nz = pDz / dist;
      const overlap = minDist - dist;
      const totalMass = playerMass + c.mass;
      const playerShare = c.mass / totalMass;
      const carShare = playerMass / totalMass;

      pushX += nx * overlap * Math.max(0.25, playerShare * 1.15);
      pushZ += nz * overlap * Math.max(0.25, playerShare * 1.15);
      c.x -= nx * overlap * carShare;
      c.z -= nz * overlap * carShare;

      // Relative velocity along contact normal
      const relVx = playerVx - c.vx;
      const relVz = playerVz - c.vz;
      const vn = relVx * nx + relVz * nz;
      const impactSpeed = Math.max(0, -vn);

      if (impactSpeed > 0.5) {
        const restitution = 0.38;
        const jMag = ((1 + restitution) * impactSpeed) / (1 / playerMass + 1 / c.mass);
        impulseVx += (jMag / playerMass) * nx;
        impulseVz += (jMag / playerMass) * nz;
        c.vx -= (jMag / c.mass) * nx * 1.25;
        c.vz -= (jMag / c.mass) * nz * 1.25;

        // Spin traffic car sideways realistically based on off-center hit!
        const hitTorque = ((pDx * c.vz - pDz * c.vx) * 0.008 + (impactSpeed * 0.08 * (nx * c.vz - nz * c.vx > 0 ? 1 : -1))) * (1500 / c.mass);
        c.angularVelocity = Math.max(-4.2, Math.min(4.2, c.angularVelocity + hitTorque));
        c.hitTimer = Math.max(c.hitTimer, Math.min(2.6, 0.9 + impactSpeed * 0.06));
        hitStrength = Math.max(hitStrength, Math.min(1.0, impactSpeed / 28));
      } else {
        hitStrength = Math.max(hitStrength, Math.min(0.85, overlap / 1.5));
      }
      hit = true;
    }
  }

  return { hit, pushX, pushZ, hitStrength, honk, impulseVx, impulseVz };
}
