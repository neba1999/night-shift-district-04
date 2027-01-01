import {
  getSurfaceAt,
  isOnTougeRoad,
  sampleGroundHeight,
  sampleGroundNormal,
  type AABB,
  type BeachStripDef,
  type CausewayDef,
  type CheckpointDef,
  type HillDef,
  type SurfaceType,
} from './worldData';

export interface DrivableExtension {
  causeway: CausewayDef;
  beach: BeachStripDef;
  westHill?: HillDef;
}

export interface CarState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number; // radians; 0 = -Z (north), CCW positive
  angularVelocity: number;
  speed: number; // signed forward speed in m/s
  lateralSpeed: number; // signed right-side slip speed in m/s
  steerAngle: number; // actual front wheel steer angle (speed-sensitive)
  // 4-wheel weight transfer & suspension spring-damper state
  longAccel: number; // m/s^2 (positive = accelerating, negative = braking)
  latAccel: number; // m/s^2 (positive = turning right / pushing left)
  pitch: number; // radians (+ squat under accel, - nose dive under brake)
  pitchVel: number;
  roll: number; // radians (lean outward in corners)
  rollVel: number;
  // Individual wheel loads (normalized ~0.25 each, sum = 1.0)
  wheelLoads: [number, number, number, number]; // [FL, FR, RL, RR]
  frontSlipAngle: number; // radians
  rearSlipAngle: number; // radians
  surface: SurfaceType;
  // Powertrain RPM & 6-speed gearbox curve
  rpm: number; // 850..7800
  gearIndex: number; // -1 = R, 0 = N, 1..6 = forward gears
  shiftTimer: number; // brief torque cut during upshift
  // Status flags
  boost: number; // 0..100
  isBoosting: boolean;
  isDrifting: boolean;
  isBraking: boolean;
  brakeIntensity: number; // 0..1 smoothed for rear LED glow on braking/decel
  driftIntensity: number; // 0..1 for smoke/audio
  driftAngleDeg: number; // live slip angle in degrees for HUD / drift scoring
  wheelSpin: number; // accumulated radians
  collided: boolean;
  collisionImpulse: number; // 0..1 normalized hit strength
  // Terrain elevation & slope orientation (0/flat everywhere inside city)
  groundY: number;
  slopePitch: number;
  slopeRoll: number;
}

export interface ControlInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  boost: boolean;
}

export const CAR_PHYSICS = {
  radius: 1.9,
  mass: 1420, // kg (E36 M3 curb weight feel)
  inertia: 2380, // kg*m^2 yaw moment of inertia (planted yet playful)
  halfWheelbase: 1.35, // E36 2.70m wheelbase
  halfTrack: 0.88,
  cgHeight: 0.49, // sporty lowered coilover stance
  // 6-speed ZF/Getrag inspired gearbox ratios
  gearRatios: [0, 3.56, 2.34, 1.66, 1.24, 1.0, 0.83],
  finalDrive: 3.46,
  wheelRadius: 0.34,
  idleRpm: 880,
  redlineRpm: 7500,
  shiftUpRpm: 6900,
  shiftDownRpm: 3500,
  maxSpeed: 64, // ~230 km/h top normal speed
  boostMaxSpeed: 80, // ~288 km/h boosted straightaway speed
  reverseMaxSpeed: 21,
  // Balanced Pacejka-style tire curve tuned for crisp street grip + smooth, holdable E36 RWD drifts
  tireStiffnessFront: 7.4,
  tireStiffnessRear: 5.8,
  tirePeakShape: 1.38,
  maxGripMu: 1.34, // responsive sport tires that break cleanly into controllable slides
  brakeDecelMax: 27, // strong M3 brakes without violent snap
  // Suspension spring-damper constants (planted coilover feel)
  pitchStiffness: 72,
  pitchDamping: 12.2,
  rollStiffness: 62,
  rollDamping: 10.8,
  // Boost energy
  boostDrainRate: 26,
  boostRechargeRate: 15,
  boostDriftBonus: 22,
};

export const SURFACE_GRIP: Record<SurfaceType, { grip: number; drag: number }> = {
  asphalt: { grip: 1.0, drag: 1.0 },
  curb: { grip: 0.86, drag: 1.26 },
  shoulder: { grip: 0.72, drag: 1.75 },
};

export function createInitialCarState(x: number, z: number, heading: number): CarState {
  return {
    x,
    z,
    vx: 0,
    vz: 0,
    heading,
    angularVelocity: 0,
    speed: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    longAccel: 0,
    latAccel: 0,
    pitch: 0,
    pitchVel: 0,
    roll: 0,
    rollVel: 0,
    wheelLoads: [0.25, 0.25, 0.25, 0.25],
    frontSlipAngle: 0,
    rearSlipAngle: 0,
    surface: 'asphalt',
    rpm: CAR_PHYSICS.idleRpm,
    gearIndex: 0,
    shiftTimer: 0,
    boost: 100,
    isBoosting: false,
    isDrifting: false,
    isBraking: false,
    brakeIntensity: 0,
    driftIntensity: 0,
    driftAngleDeg: 0,
    wheelSpin: 0,
    collided: false,
    collisionImpulse: 0,
    groundY: sampleGroundHeight(x, z),
    slopePitch: 0,
    slopeRoll: 0,
  };
}

/**
 * Simplified Pacejka magic formula lateral force normalized per unit load.
 */
function lateralTireCurve(slipAngle: number, stiffness: number, mu: number): number {
  const x = stiffness * slipAngle;
  return -mu * Math.sin(CAR_PHYSICS.tirePeakShape * Math.atan(x));
}

/**
 * Torque curve factor (0.58..1.0) mimicking a creamy inline-6 peaking around 5,600-6,600 RPM.
 */
export function engineTorqueFactor(rpm: number): number {
  const norm = Math.max(0, Math.min(1, (rpm - 900) / (CAR_PHYSICS.redlineRpm - 900)));
  const peak = 1.0 - 0.72 * Math.pow(norm - 0.72, 2);
  return Math.max(0.58, Math.min(1.0, peak));
}

/**
 * Computes crank RPM from vehicle forward speed and active gear ratio.
 */
function computeWheelRpm(absSpeedMs: number, gearIndex: number): number {
  const g = Math.max(1, Math.min(6, Math.abs(gearIndex)));
  const ratio = CAR_PHYSICS.gearRatios[g] * CAR_PHYSICS.finalDrive;
  const wheelRadPerSec = absSpeedMs / CAR_PHYSICS.wheelRadius;
  const crankRpm = (wheelRadPerSec * ratio * 60) / (Math.PI * 2);
  return Math.max(CAR_PHYSICS.idleRpm, Math.min(CAR_PHYSICS.redlineRpm + 180, crankRpm));
}

/**
 * Single stable physics substep (max 1/80s) preventing Euler oscillation at low speeds
 * or software WebGL frame times.
 */
function substepCarPhysics(
  state: CarState,
  input: ControlInput,
  stepDt: number,
  colliders: AABB[],
  boundaryHalfSize: number,
  roadCoords?: number[],
  globalGripMul = 1.0,
  clutchKick = false,
  extension?: DrivableExtension
): CarState {
  const sinH = Math.sin(state.heading);
  const cosH = Math.cos(state.heading);
  const fwdX = -sinH;
  const fwdZ = -cosH;
  const rightX = cosH;
  const rightZ = -sinH;

  // Decompose current velocity into local car frame
  const vLong = state.vx * fwdX + state.vz * fwdZ;
  const vLat = state.vx * rightX + state.vz * rightZ;
  const absSpeed = Math.abs(vLong);

  // Surface detection beneath car center, modulated by global weather grip (e.g. rain)
  let surface: SurfaceType = getSurfaceAt(state.x, state.z, roadCoords);
  if (extension) {
    const cw = extension.causeway;
    const b = extension.beach;
    if (
      state.x >= cw.startX - 4 &&
      state.x <= cw.endX + 4 &&
      Math.abs(state.z - cw.centerZ) <= cw.halfWidth - 1.2
    ) {
      surface = 'asphalt';
    } else if (
      state.x >= b.minX &&
      state.x <= b.minX + 52 &&
      Math.abs(state.z - cw.centerZ) <= 18
    ) {
      surface = 'asphalt';
    } else if (state.x > b.minX) {
      surface = 'shoulder';
    } else if (extension.westHill && state.x < extension.westHill.maxX + 2) {
      surface = isOnTougeRoad(state.x, state.z) ? 'asphalt' : 'shoulder';
    }
  }
  const rawSurfProps = SURFACE_GRIP[surface];
  const effectiveGrip = rawSurfProps.grip * globalGripMul;
  const surfProps = { grip: effectiveGrip, drag: rawSurfProps.drag };

  // Boost logic
  const wantsBoost = input.boost && input.forward && state.boost > 2;
  const isBoosting = wantsBoost && (state.isBoosting ? state.boost > 0.5 : state.boost > 8);
  let boost = state.boost;
  if (isBoosting) {
    boost = Math.max(0, boost - CAR_PHYSICS.boostDrainRate * stepDt);
  } else {
    const recharge =
      CAR_PHYSICS.boostRechargeRate + (state.isDrifting ? CAR_PHYSICS.boostDriftBonus : 0);
    boost = Math.min(100, boost + recharge * stepDt);
  }

  // 1. Speed-Sensitive Steering Angle (snappy drift counter-steer authority, calm at 240+ km/h)
  const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const speedNorm = Math.min(1, absSpeed / CAR_PHYSICS.boostMaxSpeed);
  const isSlidingAlready = absSpeed > 8 && Math.abs(vLat) > 2.2;
  const maxSteerAngle = isSlidingAlready
    ? Math.max(0.36, 0.56 - speedNorm * 0.22) // wide E36 drift-kit lock angle during active slides
    : 0.52 - speedNorm * 0.36; // 0.52 rad (~30 deg) -> 0.16 rad (~9 deg)
  const targetSteer = steerInput * maxSteerAngle;
  const steerRate =
    steerInput === 0
      ? 9.8 + speedNorm * 4.8 // smooth self-centering return-to-center
      : isSlidingAlready
      ? 13.5 // fast transitions when catching or flipping a drift
      : 10.6 - speedNorm * 2.6;
  const steerAngle =
    state.steerAngle + (targetSteer - state.steerAngle) * (1 - Math.exp(-steerRate * stepDt));

  // -------------------------------------------------------------------------
  // 2. RPM & 6-Speed Automatic Gearbox Curve
  // -------------------------------------------------------------------------
  let gearIndex = state.gearIndex;
  let shiftTimer = Math.max(0, state.shiftTimer - stepDt);

  if (vLong < -0.5) {
    gearIndex = -1;
  } else if (absSpeed < 0.45 && !input.forward) {
    gearIndex = 0;
  } else {
    if (gearIndex <= 0) gearIndex = 1;
    const curRpm = computeWheelRpm(absSpeed, gearIndex);
    if (curRpm > CAR_PHYSICS.shiftUpRpm && gearIndex < 6 && input.forward && shiftTimer <= 0) {
      gearIndex++;
      shiftTimer = 0.1;
    } else if (curRpm < CAR_PHYSICS.shiftDownRpm && gearIndex > 1 && shiftTimer <= 0) {
      gearIndex--;
    }
  }

  const targetRpm =
    gearIndex === 0
      ? input.forward
        ? 3800
        : CAR_PHYSICS.idleRpm
      : computeWheelRpm(absSpeed, gearIndex);
  const rpm = state.rpm + (targetRpm - state.rpm) * (1 - Math.exp(-13 * stepDt));

  // -------------------------------------------------------------------------
  // 3. Longitudinal Forces (Engine torque curve, Brake, Handbrake, Aero Drag)
  // -------------------------------------------------------------------------
  let longForce = 0;
  let isBraking = false;
  let decelGlowTarget = 0;

  const shiftCut = shiftTimer > 0 && !isBoosting ? 0.55 : 1.0;
  const torqueMult = engineTorqueFactor(rpm);

  if (input.forward) {
    const baseThrust = isBoosting
      ? 42 * CAR_PHYSICS.mass
      : (15.5 + torqueMult * 15.0) * CAR_PHYSICS.mass;
    const gearBoost = gearIndex <= 1 ? 1.18 : gearIndex === 2 ? 1.06 : gearIndex === 3 ? 0.96 : 0.87;
    const topSpeed = isBoosting ? CAR_PHYSICS.boostMaxSpeed : CAR_PHYSICS.maxSpeed;
    const speedHeadroom = Math.max(0, 1 - Math.pow(Math.max(0, vLong) / topSpeed, 3.0));
    longForce += baseThrust * gearBoost * shiftCut * speedHeadroom * surfProps.grip;
  } else if (input.backward) {
    if (vLong > 1.2) {
      longForce -= CAR_PHYSICS.brakeDecelMax * CAR_PHYSICS.mass * surfProps.grip;
      isBraking = true;
      decelGlowTarget = 1.0;
    } else if (vLong > -CAR_PHYSICS.reverseMaxSpeed) {
      longForce -= 16 * CAR_PHYSICS.mass * surfProps.grip;
      decelGlowTarget = 0.28;
    }
  } else if (vLong > 4.0) {
    decelGlowTarget = Math.min(0.42, vLong / 95);
  }

  if (input.handbrake) {
    isBraking = true;
    decelGlowTarget = 1.0;
    // Moderate rear lockup drag so drifting carries thrilling speed instead of bogging down!
    if (vLong > 0.5) {
      longForce -= (input.forward ? 4.4 : 8.5) * CAR_PHYSICS.mass * surfProps.grip;
    } else if (vLong < -0.5) {
      longForce += 8.5 * CAR_PHYSICS.mass * surfProps.grip;
    }
  }

  // LSD Power-Drift Carry Assist: throttle holds smooth forward momentum through wide drift angles
  if (input.forward && absSpeed > 9 && Math.abs(vLat) > 2.6 && !isBraking) {
    const slideBoost = Math.min(1, Math.abs(vLat) / 14);
    longForce += 4.2 * CAR_PHYSICS.mass * slideBoost * surfProps.grip;
  }

  // Rolling resistance + aerodynamic drag scaled by surface
  const rollingDrag =
    1.15 * CAR_PHYSICS.mass * surfProps.drag * Math.sign(vLong || 0) * Math.min(1, absSpeed * 1.4);
  const aeroDrag = 0.36 * vLong * absSpeed;
  longForce -= rollingDrag + aeroDrag;

  // Natural gravity component along coastal hill slopes (pulls back uphill, speeds downhill)
  if (state.slopePitch !== 0) {
    longForce -= Math.sin(state.slopePitch) * CAR_PHYSICS.mass * 9.81 * 0.72;
  }

  // -------------------------------------------------------------------------
  // 4. Dynamic Weight Transfer -> Individual 4-Wheel Normal Loads
  // -------------------------------------------------------------------------
  const weightN = CAR_PHYSICS.mass * 9.81;
  const maxLongTransfer = 0.16;
  const maxLatTransfer = 0.14;

  const longShift = Math.max(
    -maxLongTransfer,
    Math.min(maxLongTransfer, (state.longAccel / 20) * (CAR_PHYSICS.cgHeight / (CAR_PHYSICS.halfWheelbase * 2)) * 1.45)
  );
  const latShift = Math.max(
    -maxLatTransfer,
    Math.min(maxLatTransfer, (state.latAccel / 19) * (CAR_PHYSICS.cgHeight / (CAR_PHYSICS.halfTrack * 2)) * 1.15)
  );

  const frontAxleShare = 0.5 - longShift;
  const rearAxleShare = 0.5 + longShift;

  const loadFL = Math.max(0.09, frontAxleShare * (0.5 + latShift));
  const loadFR = Math.max(0.09, frontAxleShare * (0.5 - latShift));
  const loadRL = Math.max(0.09, rearAxleShare * (0.5 + latShift));
  const loadRR = Math.max(0.09, rearAxleShare * (0.5 - latShift));
  const wheelLoads: [number, number, number, number] = [loadFL, loadFR, loadRL, loadRR];

  // -------------------------------------------------------------------------
  // 5. Stable 4-Wheel Slip-Angle, FR Power-Slide & Low-Speed Bicycle Assist
  // -------------------------------------------------------------------------
  const omega = state.angularVelocity;
  const vLatFront = vLat - omega * CAR_PHYSICS.halfWheelbase;
  const vLatRear = vLat + omega * CAR_PHYSICS.halfWheelbase;
  const vLongSafe = Math.max(absSpeed, 3.0);
  const reverseSign = vLong >= -0.25 ? 1 : -1;

  // Left steer (+steerAngle CCW) generates positive slip relative to tire-right axis -> leftward force (-X)
  const frontSlipAngle = Math.atan2(vLatFront, vLongSafe) + steerAngle * reverseSign;
  const rearSlipAngle = Math.atan2(vLatRear, vLongSafe);

  const muSurface = CAR_PHYSICS.maxGripMu * surfProps.grip;
  const muFront = muSurface * (input.handbrake ? 1.14 : isSlidingAlready ? 1.08 : 1.02);

  // Authentic E36 M3 LSD RWD drift physics:
  // - Smooth power-oversteer under throttle mid-corner (holds buttery 20°-48° slides!)
  // - Natural lift-off rotation when turning briskly without gas
  // - Instant controllable initiation on Handbrake (Space) or Clutch-Kick (Shift)
  const isCornering = Math.abs(steerInput) > 0 && absSpeed > 9;
  const throttleSlide = input.forward && (isCornering || isSlidingAlready) ? 0.78 : 1.0;
  const liftOffOversteer = !input.forward && isCornering && Math.abs(vLat) > 1.0 ? 0.86 : 1.0;
  const clutchKickFactor = clutchKick && absSpeed > 7 ? 0.44 : 1.0;
  const muRearBase = input.handbrake
    ? 0.34
    : 0.96 * throttleSlide * liftOffOversteer * clutchKickFactor;
  const progressiveDrop =
    absSpeed > 10 && Math.abs(rearSlipAngle) > 0.14
      ? Math.max(0.68, 1.0 - (Math.abs(rearSlipAngle) - 0.14) * 0.36)
      : 1.0;
  const muRear = muSurface * muRearBase * progressiveDrop;

  const fLatFL = weightN * loadFL * lateralTireCurve(frontSlipAngle, CAR_PHYSICS.tireStiffnessFront, muFront);
  const fLatFR = weightN * loadFR * lateralTireCurve(frontSlipAngle, CAR_PHYSICS.tireStiffnessFront, muFront);
  const fLatRL = weightN * loadRL * lateralTireCurve(rearSlipAngle, CAR_PHYSICS.tireStiffnessRear, muRear);
  const fLatRR = weightN * loadRR * lateralTireCurve(rearSlipAngle, CAR_PHYSICS.tireStiffnessRear, muRear);

  // Smooth fade-in from standstill into full Pacejka tire forces
  const lowSpeedFade = Math.min(1, absSpeed / 4.2);
  const totalFrontLat = (fLatFL + fLatFR) * lowSpeedFade;
  const totalRearLat = (fLatRL + fLatRR) * lowSpeedFade;

  const netLatForce = totalFrontLat * Math.cos(steerAngle) + totalRearLat;

  // Yaw torque around vertical axis (positive = CCW left turn)
  let yawTorque =
    -totalFrontLat * Math.cos(steerAngle) * CAR_PHYSICS.halfWheelbase +
    totalRearLat * CAR_PHYSICS.halfWheelbase;

  // Speed-scaled yaw damping keeps drifting smooth, predictable, and easy to hold
  const yawDamp =
    -omega * (input.handbrake || clutchKick ? 2400 : isSlidingAlready ? 3200 : 4650) * (0.45 + 0.55 * lowSpeedFade);
  yawTorque += yawDamp;

  // Progressive speed-scaled handbrake drift kick (snappy initiation without helicopter spinouts!)
  if (input.handbrake && absSpeed > 5 && Math.abs(steerInput) > 0) {
    const kickScale = Math.min(1, (absSpeed - 5) / 12);
    yawTorque += steerInput * 4450 * kickScale * Math.max(0.8, surfProps.grip);
  }

  // Clutch-kick snap when tapping Shift while cornering
  if (clutchKick && absSpeed > 7 && Math.abs(steerInput) > 0) {
    const kickScale = Math.min(1, (absSpeed - 7) / 14);
    yawTorque += steerInput * 3650 * kickScale;
  }

  // Fixed counter-steer stability assist!
  // Turning LEFT (+steerInput) kicks tail RIGHT (+vLat). Counter-steering RIGHT (-steerInput)
  // has OPPOSITE sign of vLat -> damp excess spin & keep the drift angle locked beautifully.
  const isCounterSteering =
    absSpeed > 7 &&
    steerInput !== 0 &&
    Math.abs(vLat) > 1.6 &&
    Math.sign(steerInput) === -Math.sign(vLat);
  if (isCounterSteering) {
    yawTorque -= omega * 3400;
    yawTorque += steerInput * 1950 * Math.min(1, Math.abs(vLat) / 12);
  }

  // Soft self-aligning caster torque when releasing steering (smoothly recovers from slides)
  if (steerInput === 0 && Math.abs(omega) > 0.05 && absSpeed > 6) {
    yawTorque -= Math.sign(omega) * Math.min(Math.abs(omega) * 3100, 2400);
  }

  // Gentle anti-spin clamp on extreme slip angles so drifts stay cinematic & playable
  const slipAngleAbs = Math.abs(Math.atan2(vLat, Math.max(absSpeed, 1.0)));
  if (slipAngleAbs > 0.92 && Math.sign(omega) === Math.sign(vLat)) {
    yawTorque -= omega * 4800;
  }

  const nextLongAccel = longForce / CAR_PHYSICS.mass;
  const nextLatAccel = netLatForce / CAR_PHYSICS.mass;

  // Integrate linear & angular velocities with centripetal coupling
  let nextVLong = vLong + (nextLongAccel - omega * vLat) * stepDt;
  let nextVLat = vLat + (nextLatAccel + omega * vLong) * stepDt;
  let nextOmega = omega + (yawTorque / CAR_PHYSICS.inertia) * stepDt;

  // Smooth kinematic bicycle steering blend at very low speed (< 7 m/s) for crisp tight turns
  if (absSpeed > 0.35 && absSpeed < 7.0) {
    const wheelbase = CAR_PHYSICS.halfWheelbase * 2;
    const kinOmega = (vLong / wheelbase) * Math.tan(steerAngle);
    const blend = Math.max(0, 1 - absSpeed / 7.0);
    nextOmega = nextOmega + (kinOmega - nextOmega) * Math.min(1, blend * 10 * stepDt);
  }

  // Clamp near zero to prevent micro-creeping when parked
  if (!input.forward && !input.backward && Math.abs(nextVLong) < 0.14 && Math.abs(nextVLat) < 0.14) {
    nextVLong = 0;
    nextVLat = 0;
    nextOmega *= Math.exp(-14 * stepDt);
  }

  // Caps prevent unrealistic helicopter spinouts while permitting deep drift angles
  nextOmega = Math.max(-2.85, Math.min(2.85, nextOmega));
  if (Math.abs(nextVLat) > 28) nextVLat = Math.sign(nextVLat) * 28;

  // Extra lateral grip damping at parking speeds
  if (Math.abs(nextVLong) < 2.2) {
    nextVLat *= Math.exp(-10 * stepDt);
    nextOmega *= Math.exp(-6 * stepDt);
  }

  const nextHeading = state.heading + nextOmega * stepDt;
  const nSin = Math.sin(nextHeading);
  const nCos = Math.cos(nextHeading);
  const nFwdX = -nSin;
  const nFwdZ = -nCos;
  const nRightX = nCos;
  const nRightZ = -nSin;

  let vx = nFwdX * nextVLong + nRightX * nextVLat;
  let vz = nFwdZ * nextVLong + nRightZ * nextVLat;
  let finalOmega = nextOmega;

  let x = state.x + vx * stepDt;
  let z = state.z + vz * stepDt;

  // -------------------------------------------------------------------------
  // 6. Water-Barrier & Building Collision Resolution (smooth wall-scraping)
  // -------------------------------------------------------------------------
  let collided = false;
  let collisionImpulse = 0;

  const limit = boundaryHalfSize - CAR_PHYSICS.radius;
  const onCausewayOrBeach =
    extension &&
    x > limit - 4 &&
    ((x <= extension.causeway.endX + 4 &&
      Math.abs(z - extension.causeway.centerZ) <= extension.causeway.halfWidth) ||
      (x >= extension.beach.minX - 2 && x <= extension.beach.maxX));

  const westHill = extension?.westHill;
  const onWestHill =
    westHill && x < -limit + 4 && x >= westHill.minX && Math.abs(z) <= westHill.maxZ;

  if (westHill && onWestHill) {
    // Allow driving cleanly through the west seawall gap onto the rolling hills & touge road
    const inSeamZone = x > -limit - 4 && Math.abs(z - westHill.gapZ) > westHill.gapHalfWidth - 1.2;
    if (inSeamZone && state.x >= -limit - 2) {
      collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vx) / 32));
      x = -limit;
      vx = Math.abs(vx) * 0.28;
      finalOmega *= 0.6;
      collided = true;
    } else if (x > -limit - 2.2 && Math.abs(z - westHill.gapZ) > westHill.gapHalfWidth - 1.2 && state.x < -limit - 1.5) {
      // Keep car from clipping back into the city seawall from the hillside
      x = -limit - 2.2;
      vx = -Math.abs(vx) * 0.22;
      finalOmega *= 0.6;
      collided = true;
    }
    // Outer coastal hill rim clamped smoothly above water shoreline
    const minHillX = westHill.minX + 38;
    const maxHillZ = westHill.maxZ - 48;
    if (x < minHillX) {
      collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vx) / 32));
      x = minHillX;
      vx = Math.abs(vx) * 0.22;
      finalOmega *= 0.6;
      collided = true;
    }
    if (z < -maxHillZ) {
      collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vz) / 32));
      z = -maxHillZ;
      vz = Math.abs(vz) * 0.22;
      finalOmega *= 0.6;
      collided = true;
    } else if (z > maxHillZ) {
      collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vz) / 32));
      z = maxHillZ;
      vz = -Math.abs(vz) * 0.22;
      finalOmega *= 0.6;
      collided = true;
    }
  } else if (x < -limit) {
    const inWestGap =
      westHill && Math.abs(z - westHill.gapZ) <= westHill.gapHalfWidth - 1.2;
    if (!inWestGap) {
      collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vx) / 32));
      x = -limit;
      vx = Math.abs(vx) * 0.28;
      finalOmega *= 0.6;
      collided = true;
    }
  } else if (extension && onCausewayOrBeach) {
    const cw = extension.causeway;
    const b = extension.beach;
    if (x < b.minX) {
      // On causeway bridge deck -> clamp north/south guardrails
      const railHalf = cw.halfWidth - CAR_PHYSICS.radius - 0.55;
      if (z < cw.centerZ - railHalf) {
        collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vz) / 32));
        z = cw.centerZ - railHalf;
        vz = Math.abs(vz) * 0.25;
        finalOmega *= 0.6;
        collided = true;
      } else if (z > cw.centerZ + railHalf) {
        collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vz) / 32));
        z = cw.centerZ + railHalf;
        vz = -Math.abs(vz) * 0.25;
        finalOmega *= 0.6;
        collided = true;
      }
    } else {
      // On sandy Miami beach strip -> clamp gently at water shoreline & beach ends
      const beachMaxX = b.maxX - 18 - CAR_PHYSICS.radius;
      const beachMinZ = b.minZ + 8 + CAR_PHYSICS.radius;
      const beachMaxZ = b.maxZ - 8 - CAR_PHYSICS.radius;
      if (x > beachMaxX) {
        collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vx) / 32));
        x = beachMaxX;
        vx = -Math.abs(vx) * 0.22;
        finalOmega *= 0.6;
        collided = true;
      }
      if (z < beachMinZ) {
        collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vz) / 32));
        z = beachMinZ;
        vz = Math.abs(vz) * 0.22;
        finalOmega *= 0.6;
        collided = true;
      } else if (z > beachMaxZ) {
        collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vz) / 32));
        z = beachMaxZ;
        vz = -Math.abs(vz) * 0.22;
        finalOmega *= 0.6;
        collided = true;
      }
      // Prevent driving back into ocean west of beach outside causeway ramp
      if (x < b.minX + CAR_PHYSICS.radius && Math.abs(z - cw.centerZ) > cw.halfWidth - 0.8) {
        collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vx) / 32));
        x = b.minX + CAR_PHYSICS.radius;
        vx = Math.abs(vx) * 0.22;
        finalOmega *= 0.6;
        collided = true;
      }
    }
  } else if (x > limit) {
    // Allow slipping smoothly into the causeway gap if aligned along z=0
    const inGap =
      extension && Math.abs(z - extension.causeway.centerZ) <= extension.causeway.halfWidth - 1.2;
    if (!inGap) {
      collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vx) / 32));
      x = limit;
      vx = -Math.abs(vx) * 0.28;
      finalOmega *= 0.6;
      collided = true;
    }
  }

  if ((!extension || x <= limit + 1) && !onWestHill) {
    if (z < -limit) {
      collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vz) / 32));
      z = -limit;
      vz = Math.abs(vz) * 0.28;
      finalOmega *= 0.6;
      collided = true;
    } else if (z > limit) {
      collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vz) / 32));
      z = limit;
      vz = -Math.abs(vz) * 0.28;
      finalOmega *= 0.6;
      collided = true;
    }
  }

  const r = CAR_PHYSICS.radius;
  const rSq = r * r;
  for (let i = 0; i < colliders.length; i++) {
    const box = colliders[i];
    if (x + r < box.minX || x - r > box.maxX || z + r < box.minZ || z - r > box.maxZ) {
      continue;
    }

    const closestX = Math.max(box.minX, Math.min(x, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
    const dx = x - closestX;
    const dz = z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < rSq) {
      collided = true;
      let nx = 0;
      let nz = 0;
      let pen = 0;

      if (distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        nx = dx / dist;
        nz = dz / dist;
        pen = r - dist;
      } else {
        const dLeft = x - box.minX;
        const dRight = box.maxX - x;
        const dTop = z - box.minZ;
        const dBot = box.maxZ - z;
        const minEdge = Math.min(dLeft, dRight, dTop, dBot);
        if (minEdge === dLeft) {
          nx = -1;
          pen = dLeft + r;
        } else if (minEdge === dRight) {
          nx = 1;
          pen = dRight + r;
        } else if (minEdge === dTop) {
          nz = -1;
          pen = dTop + r;
        } else {
          nz = 1;
          pen = dBot + r;
        }
      }

      x += nx * pen;
      z += nz * pen;

      const vn = vx * nx + vz * nz;
      if (vn < 0) {
        collisionImpulse = Math.max(collisionImpulse, Math.min(1, Math.abs(vn) / 32));
        const restitution = 0.25;
        vx -= (1 + restitution) * vn * nx;
        vz -= (1 + restitution) * vn * nz;
        vx *= 0.91;
        vz *= 0.91;
        finalOmega *= 0.55;
      }
    }
  }

  // Final post-collision local frame speeds
  const finalFwd = vx * nFwdX + vz * nFwdZ;
  const finalLat = vx * nRightX + vz * nRightZ;

  // -------------------------------------------------------------------------
  // 7. Second-Order Spring-Damper Chassis Weight Transfer (Pitch & Roll)
  // -------------------------------------------------------------------------
  const smoothLongAccel = state.longAccel + (nextLongAccel - state.longAccel) * (1 - Math.exp(-10 * stepDt));
  const smoothLatAccel = state.latAccel + (nextLatAccel - state.latAccel) * (1 - Math.exp(-10 * stepDt));

  // Squat (+X pitch) under accel/boost, pronounced nose-dive (-X pitch) under braking
  const boostSquat = isBoosting ? 0.018 : 0;
  const brakeDive = isBraking ? -0.022 : 0;
  const targetPitch = Math.max(
    -0.085,
    Math.min(0.072, smoothLongAccel * 0.0023 + boostSquat + brakeDive)
  );
  // Roll outward in corners and lean slightly deeper while drifting sideways
  const driftRollLean = Math.abs(finalFwd) > 8 ? -Math.max(-1, Math.min(1, finalLat / 14)) * 0.022 : 0;
  const targetRoll = Math.max(-0.105, Math.min(0.105, -smoothLatAccel * 0.0041 + driftRollLean));

  const pitchAccelSpring =
    (targetPitch - state.pitch) * CAR_PHYSICS.pitchStiffness - state.pitchVel * CAR_PHYSICS.pitchDamping;
  const pitchVel = state.pitchVel + pitchAccelSpring * stepDt;
  const pitch = state.pitch + pitchVel * stepDt;

  const rollAccelSpring =
    (targetRoll - state.roll) * CAR_PHYSICS.rollStiffness - state.rollVel * CAR_PHYSICS.rollDamping;
  const rollVel = state.rollVel + rollAccelSpring * stepDt;
  const roll = state.roll + rollVel * stepDt;

  // Smoothed brake-light glow intensity on braking or engine-braking decel
  const brakeIntensity =
    state.brakeIntensity + (decelGlowTarget - state.brakeIntensity) * (1 - Math.exp(-14 * stepDt));

  const driftAngleDeg =
    Math.abs(finalFwd) > 3.5
      ? Math.round(Math.abs(Math.atan2(finalLat, Math.max(Math.abs(finalFwd), 1.0))) * (180 / Math.PI))
      : 0;
  const isDrifting =
    Math.abs(finalFwd) > 6.5 &&
    (input.handbrake || Math.abs(finalLat) > 3.4 || Math.abs(rearSlipAngle) > 0.18 || driftAngleDeg >= 12);
  const driftIntensity = isDrifting
    ? Math.min(1, Math.max(0.28, Math.max(Math.abs(finalLat) / 13, Math.abs(rearSlipAngle) * 1.5, driftAngleDeg / 38)))
    : 0;

  // Terrain height & chassis slope orientation matching hill/touge normal
  const groundY = sampleGroundHeight(x, z);
  const gn = sampleGroundNormal(x, z);
  // Project surface normal into car's local forward/right frame for exact pitch/roll
  const fwdSlope = -(gn.nx * nFwdX + gn.nz * nFwdZ);
  const rightSlope = gn.nx * nRightX + gn.nz * nRightZ;
  const targetSlopePitch = Math.atan2(fwdSlope, Math.max(0.25, gn.ny));
  const targetSlopeRoll = Math.atan2(rightSlope, Math.max(0.25, gn.ny));
  const slopeLerp = 1 - Math.exp(-16 * stepDt);
  const slopePitch = state.slopePitch + (targetSlopePitch - state.slopePitch) * slopeLerp;
  const slopeRoll = state.slopeRoll + (targetSlopeRoll - state.slopeRoll) * slopeLerp;

  return {
    x,
    z,
    vx,
    vz,
    heading: nextHeading,
    angularVelocity: finalOmega,
    speed: finalFwd,
    lateralSpeed: finalLat,
    steerAngle,
    longAccel: smoothLongAccel,
    latAccel: smoothLatAccel,
    pitch,
    pitchVel,
    roll,
    rollVel,
    wheelLoads,
    frontSlipAngle,
    rearSlipAngle,
    surface,
    rpm,
    gearIndex,
    shiftTimer,
    boost,
    isBoosting,
    isDrifting,
    isBraking,
    brakeIntensity,
    driftIntensity,
    driftAngleDeg,
    wheelSpin: state.wheelSpin + (finalFwd / CAR_PHYSICS.wheelRadius) * stepDt,
    collided,
    collisionImpulse,
    groundY,
    slopePitch,
    slopeRoll,
  };
}

/**
 * Full 4-wheel slip-angle, weight-transfer, speed-sensitive steering,
 * RPM/gear curve, and surface-grip simulation step in the XZ plane.
 * Uses internal fixed substeps (<= 12.5ms) for rock-solid tire stability.
 */
export function stepCarPhysics(
  state: CarState,
  input: ControlInput,
  dt: number,
  colliders: AABB[],
  boundaryHalfSize: number,
  roadCoords?: number[],
  globalGripMul = 1.0,
  clutchKick = false,
  extension?: DrivableExtension
): CarState {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  if (clampedDt <= 0) return state;

  const substeps = Math.max(1, Math.ceil(clampedDt / 0.0125));
  const subDt = clampedDt / substeps;

  let cur = state;
  let anyCollided = false;
  let maxImpulse = 0;

  for (let i = 0; i < substeps; i++) {
    cur = substepCarPhysics(
      cur,
      input,
      subDt,
      colliders,
      boundaryHalfSize,
      roadCoords,
      globalGripMul,
      clutchKick,
      extension
    );
    if (cur.collided) {
      anyCollided = true;
      if (cur.collisionImpulse > maxImpulse) maxImpulse = cur.collisionImpulse;
    }
  }

  return anyCollided ? { ...cur, collided: true, collisionImpulse: maxImpulse } : cur;
}

export function checkCheckpointHit(x: number, z: number, checkpoint: CheckpointDef): boolean {
  const dx = x - checkpoint.x;
  const dz = z - checkpoint.z;
  return dx * dx + dz * dz <= checkpoint.radius * checkpoint.radius;
}

export function speedMsToKmh(speedMs: number): number {
  return Math.round(Math.abs(speedMs) * 3.6);
}

export function estimateGear(speedKmh: number, isReverse: boolean): string {
  if (speedKmh < 2) return 'N';
  if (isReverse) return 'R';
  if (speedKmh < 42) return '1';
  if (speedKmh < 82) return '2';
  if (speedKmh < 126) return '3';
  if (speedKmh < 168) return '4';
  if (speedKmh < 214) return '5';
  return '6';
}

export function formatGear(gearIndex: number): string {
  if (gearIndex === -1) return 'R';
  if (gearIndex === 0) return 'N';
  return String(gearIndex);
}
