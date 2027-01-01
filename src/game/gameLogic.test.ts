import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWorldData,
  findNearestRoadPoint,
  GARAGE_CENTER,
  getCompassLabel,
  getDistrictName,
  getTrafficLightState,
  isOnRoad,
  sampleGroundHeight,
  sampleGroundNormal,
} from './worldData';
import {
  applyDeliveryDamage,
  BUST_DURATION,
  BUST_FINE,
  computeDeliveryPayout,
  createInitialMissionState,
  DELIVERY_REWARD,
  EVADE_DURATION,
  RACE_REWARDS,
  ROBBERY_DURATION,
  ROBBERY_REWARD,
  startCarDelivery,
  startStoreRobbery,
  startStreetRace,
  stepMissions,
} from './missions';
import {
  createInitialCarState,
  stepCarPhysics,
  checkCheckpointHit,
  speedMsToKmh,
  estimateGear,
  type ControlInput,
} from './physics';
import {
  createInitialProgress,
  advanceCheckpoint,
  ENVIRONMENT_ORDER,
  ENVIRONMENT_PRESETS,
  formatTime,
  getQualitySettings,
} from './rules';
import { createTrafficCars, stepTraffic } from './traffic';
import { createPedestrians, findNearestNpc, stepPedestrians } from './pedestrians';

const NO_INPUT: ControlInput = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  handbrake: false,
  boost: false,
};

test('spawn point is on open road facing clear sightline to checkpoint 1', () => {
  const world = buildWorldData();
  assert.equal(isOnRoad(world.spawn.x, world.spawn.z, world.roadCoords, world.roadWidth), true);

  // Check there are no colliders obstructing the spawn-to-CP1 straight corridor
  const cp1 = world.checkpoints[0];
  for (let z = world.spawn.z; z >= cp1.z; z -= 4) {
    for (const box of world.colliders) {
      const hit =
        world.spawn.x + 2 > box.minX &&
        world.spawn.x - 2 < box.maxX &&
        z + 2 > box.minZ &&
        z - 2 < box.maxZ;
      assert.equal(hit, false, `Spawn corridor blocked at z=${z}`);
    }
  }
});

test('all 5 checkpoints sit cleanly on road intersections with zero building overlaps', () => {
  const world = buildWorldData();
  assert.equal(world.checkpoints.length, 5);
  for (const cp of world.checkpoints) {
    assert.equal(isOnRoad(cp.x, cp.z, world.roadCoords, world.roadWidth), true, `CP ${cp.index} off road`);
    for (const box of world.colliders) {
      const hit =
        cp.x + 3 > box.minX &&
        cp.x - 3 < box.maxX &&
        cp.z + 3 > box.minZ &&
        cp.z - 3 < box.maxZ;
      assert.equal(hit, false, `CP ${cp.index} overlaps collider`);
    }
  }
});

test('car accelerates forward along -Z, drifts with handbrake, boosts faster, and respects boundary', () => {
  const world = buildWorldData();
  let car = createInitialCarState(world.spawn.x, world.spawn.z, world.spawn.heading);

  // Accelerate for 2 seconds
  for (let i = 0; i < 120; i++) {
    car = stepCarPhysics(car, { ...NO_INPUT, forward: true }, 1 / 60, world.colliders, world.boundaryHalfSize);
  }
  assert.ok(car.speed > 30, `expected brisk acceleration, got ${car.speed}`);
  assert.ok(car.z < world.spawn.z - 40, 'car should move north (-Z)');
  const normalSpeed = car.speed;

  // Engage boost + forward
  for (let i = 0; i < 60; i++) {
    car = stepCarPhysics(car, { ...NO_INPUT, forward: true, boost: true }, 1 / 60, world.colliders, world.boundaryHalfSize);
  }
  assert.ok(car.speed > normalSpeed, 'boost must increase speed');
  assert.ok(car.boost < 100, 'boost energy must drain while boosting');

  // Handbrake drift while turning right
  for (let i = 0; i < 30; i++) {
    car = stepCarPhysics(car, { ...NO_INPUT, forward: true, right: true, handbrake: true }, 1 / 60, world.colliders, world.boundaryHalfSize);
  }
  assert.equal(car.isDrifting, true, 'car should enter drift state');
  assert.ok(Math.abs(car.lateralSpeed) > 1.5, 'drift should build lateral slip');

  // Boundary clamp test
  let edgeCar = createInitialCarState(world.boundaryHalfSize - 2, 0, -Math.PI * 0.5);
  edgeCar.vx = 45;
  edgeCar = stepCarPhysics(edgeCar, { ...NO_INPUT, forward: true }, 0.05, world.colliders, world.boundaryHalfSize);
  assert.ok(edgeCar.x <= world.boundaryHalfSize - 1.8, 'car must stay inside water barriers');
  assert.equal(edgeCar.collided, true);
});

test('findNearestRoadPoint snaps off-road car onto nearest road aligned to target', () => {
  const res = findNearestRoadPoint(18, 52, undefined, { x: 0, z: 0 });
  assert.equal(res.x, 0);
  assert.equal(res.z, 52);
  assert.equal(res.heading, 0);

  const resEast = findNearestRoadPoint(100, 14, undefined, { x: 320, z: 0 });
  assert.equal(resEast.z, 0);
  assert.equal(resEast.heading, -Math.PI * 0.5);
});

test('checkpoint progression tracks 5-gate laps and completes 3-lap shift cleanly', () => {
  const world = buildWorldData();
  assert.equal(checkCheckpointHit(0, 5, world.checkpoints[0]), true);
  assert.equal(checkCheckpointHit(0, 40, world.checkpoints[0]), false);

  let prog = createInitialProgress(null);
  // Complete 15 checkpoints (3 laps * 5)
  for (let lap = 1; lap <= 3; lap++) {
    for (let cp = 0; cp < 5; cp++) {
      prog = { ...prog, elapsedTime: prog.elapsedTime + 5.2 };
      const r = advanceCheckpoint(prog);
      prog = r.progress;
      if (cp === 4) {
        assert.equal(r.completedLap, true);
        if (lap === 3) {
          assert.equal(r.finishedRun, true);
          assert.equal(prog.finished, true);
        } else {
          assert.equal(prog.lap, lap + 1);
          assert.equal(prog.checkpointsClearedInLap, 0);
        }
      }
    }
  }
  assert.equal(prog.totalCheckpointsCleared, 15);
  assert.equal(prog.lapTimes.length, 3);
  assert.ok(prog.bestLapTime !== null);
});

test('time formatting, gear estimation, and quality presets behave cleanly', () => {
  assert.equal(formatTime(null), '--:--.-');
  assert.equal(formatTime(72.34), '01:12.3');
  assert.equal(speedMsToKmh(25), 90);
  assert.equal(estimateGear(0, false), 'N');
  assert.equal(estimateGear(22, true), 'R');
  assert.equal(estimateGear(140, false), '4');
  assert.equal(getQualitySettings('low', false).shadowsEnabled, false);
  assert.equal(getQualitySettings('medium', false).shadowsEnabled, true);
  assert.equal(getQualitySettings('high', false).anisotropyCap, 16);
  assert.ok(getQualitySettings('high', false).fogDensity > getQualitySettings('medium', false).fogDensity);
  assert.equal(getQualitySettings('medium', true).shadowsEnabled, false);
});

test('4-wheel slip steering turns correctly left/right, scales down at high speed, shifts gears, and transfers weight', () => {
  const world = buildWorldData();

  // Build up speed straight first
  let straight = createInitialCarState(0, 120, 0);
  for (let i = 0; i < 180; i++) {
    straight = stepCarPhysics(straight, { ...NO_INPUT, forward: true }, 1 / 60, world.colliders, world.boundaryHalfSize, world.roadCoords);
  }
  assert.ok(straight.gearIndex >= 2, `expected upshift >= gear 2, got ${straight.gearIndex}`);
  assert.ok(straight.rpm > 1200, 'RPM should climb with speed');
  assert.ok(straight.pitch > 0.005, 'acceleration must squat chassis rearward (positive pitch)');
  assert.ok(straight.wheelLoads[2] + straight.wheelLoads[3] > straight.wheelLoads[0] + straight.wheelLoads[1], 'accel shifts load to rear wheels');

  // Hard braking -> nose dive, front weight transfer, bright brake glow
  let braking = straight;
  for (let i = 0; i < 20; i++) {
    braking = stepCarPhysics(braking, { ...NO_INPUT, backward: true }, 1 / 60, world.colliders, world.boundaryHalfSize, world.roadCoords);
  }
  assert.ok(braking.pitch < -0.005, `braking must nose-dive chassis (negative pitch), got ${braking.pitch}`);
  assert.ok(braking.brakeIntensity > 0.7, 'brake-light glow must flare under braking');
  assert.ok(braking.wheelLoads[0] + braking.wheelLoads[1] > braking.wheelLoads[2] + braking.wheelLoads[3], 'braking shifts load to front wheels');

  // Steering LEFT (A) turns heading positive (CCW) and moves car -X
  let leftCar = createInitialCarState(0, 120, 0);
  for (let i = 0; i < 90; i++) {
    leftCar = stepCarPhysics(leftCar, { ...NO_INPUT, forward: true, left: true }, 1 / 60, [], world.boundaryHalfSize, world.roadCoords);
  }
  assert.ok(leftCar.heading > 0.15, `expected CCW left heading > 0.15, got ${leftCar.heading}`);
  assert.ok(leftCar.x < -1, `expected left motion x < -1, got ${leftCar.x}`);
  assert.ok(leftCar.roll < -0.004 || leftCar.roll > 0.004, 'cornering must induce chassis roll');

  // Steering RIGHT (D) turns heading negative (CW) and moves car +X
  let rightCar = createInitialCarState(0, 120, 0);
  for (let i = 0; i < 90; i++) {
    rightCar = stepCarPhysics(rightCar, { ...NO_INPUT, forward: true, right: true }, 1 / 60, [], world.boundaryHalfSize, world.roadCoords);
  }
  assert.ok(rightCar.heading < -0.15, `expected CW right heading < -0.15, got ${rightCar.heading}`);
  assert.ok(rightCar.x > 1, `expected right motion x > 1, got ${rightCar.x}`);

  // Speed-sensitive steering: low-speed max steer > high-speed max steer
  let slowSteer = createInitialCarState(0, 120, 0);
  slowSteer.vx = 0;
  slowSteer.vz = -6;
  for (let i = 0; i < 40; i++) {
    slowSteer = stepCarPhysics(slowSteer, { ...NO_INPUT, forward: true, left: true }, 1 / 60, [], world.boundaryHalfSize, world.roadCoords);
  }
  let fastSteer = createInitialCarState(0, 120, 0);
  fastSteer.vx = 0;
  fastSteer.vz = -60;
  for (let i = 0; i < 40; i++) {
    fastSteer = stepCarPhysics(fastSteer, { ...NO_INPUT, forward: true, left: true }, 1 / 60, [], world.boundaryHalfSize, world.roadCoords);
  }
  assert.ok(Math.abs(slowSteer.steerAngle) > Math.abs(fastSteer.steerAngle), 'steer angle must tighten at high speed');
});

test('surface classification distinguishes asphalt, curbs, and shoulders', () => {
  const world = buildWorldData();
  const cAsp = createInitialCarState(0, 100, 0);
  const cCurb = createInitialCarState(11.8, 100, 0);
  const cShld = createInitialCarState(18, 100, 0);

  const s1 = stepCarPhysics(cAsp, { ...NO_INPUT, forward: true }, 1 / 60, [], world.boundaryHalfSize, world.roadCoords);
  const s2 = stepCarPhysics(cCurb, { ...NO_INPUT, forward: true }, 1 / 60, [], world.boundaryHalfSize, world.roadCoords);
  const s3 = stepCarPhysics(cShld, { ...NO_INPUT, forward: true }, 1 / 60, [], world.boundaryHalfSize, world.roadCoords);

  assert.equal(s1.surface, 'asphalt');
  assert.equal(s2.surface, 'curb');
  assert.equal(s3.surface, 'shoulder');
  assert.ok(s1.speed > s2.speed && s2.speed > s3.speed, 'asphalt accelerates stronger than curb and shoulder');
});

test('expanded city island populates living props, traffic moves cleanly, and 0.05s frames stay stable', () => {
  const world = buildWorldData();
  assert.ok(world.islandHalfSize >= 650, 'island must be expanded beyond 1.3km span');
  assert.equal(world.roadCoords.length, 9);
  assert.ok(world.trees.length + world.palmTrees.length > 80, 'city should have lush boulevard and park trees');
  assert.ok(world.billboards.length > 10, 'city should feature glowing neon billboards');
  assert.ok(world.trafficSignals.length > 20, 'major intersections should have traffic signals');
  assert.ok(world.harborCranes.length >= 4, 'north harbor should feature gantry cranes');

  // Ambient traffic advances and detects player bump
  const cars = createTrafficCars(world, 20);
  assert.equal(cars.length, 20);
  const startPos = { x: cars[0].x, z: cars[0].z };
  stepTraffic(cars, 0.5, world, 9999, 9999);
  assert.ok(
    Math.hypot(cars[0].x - startPos.x, cars[0].z - startPos.z) > 2,
    'traffic cars must move along roads'
  );
  const bump = stepTraffic(cars, 0.016, world, cars[0].x + 1.0, cars[0].z);
  assert.equal(bump.hit, true, 'traffic bump collision must trigger when player overlaps car');

  // Substep stability check at low speed with coarse dt = 0.05s (no NaN / oscillation blowup)
  let coarse = createInitialCarState(0, 186, 0);
  coarse.vz = -4.2;
  for (let i = 0; i < 40; i++) {
    coarse = stepCarPhysics(
      coarse,
      { ...NO_INPUT, forward: true, left: true },
      0.05,
      [],
      world.boundaryHalfSize,
      world.roadCoords
    );
  }
  assert.ok(Number.isFinite(coarse.x) && Number.isFinite(coarse.heading));
  assert.ok(Math.abs(coarse.angularVelocity) <= 2.9);
});

test('environment presets configure lighting, headlights, rain, and lower rain tire grip', () => {
  assert.deepEqual(ENVIRONMENT_ORDER, ['night', 'sunset', 'day', 'rain']);
  assert.equal(ENVIRONMENT_PRESETS.night.headlightsOn, true);
  assert.equal(ENVIRONMENT_PRESETS.rain.headlightsOn, true);
  assert.equal(ENVIRONMENT_PRESETS.rain.rainEnabled, true);
  assert.equal(ENVIRONMENT_PRESETS.day.headlightsOn, false);
  assert.ok(
    ENVIRONMENT_PRESETS.rain.tireGripMul < ENVIRONMENT_PRESETS.night.tireGripMul,
    'rain must lower tire grip relative to dry night'
  );

  const world = buildWorldData();
  let dry = createInitialCarState(0, 140, 0);
  let wet = createInitialCarState(0, 140, 0);
  dry.vz = -26;
  wet.vz = -26;
  for (let i = 0; i < 30; i++) {
    dry = stepCarPhysics(
      dry,
      { ...NO_INPUT, forward: true, left: true },
      1 / 60,
      [],
      world.boundaryHalfSize,
      world.roadCoords,
      ENVIRONMENT_PRESETS.night.tireGripMul,
      false
    );
    wet = stepCarPhysics(
      wet,
      { ...NO_INPUT, forward: true, left: true },
      1 / 60,
      [],
      world.boundaryHalfSize,
      world.roadCoords,
      ENVIRONMENT_PRESETS.rain.tireGripMul,
      true
    );
  }
  assert.ok(
    Math.abs(wet.lateralSpeed) > Math.abs(dry.lateralSpeed) * 1.05 || Math.abs(wet.angularVelocity) > Math.abs(dry.angularVelocity),
    'rain + clutch kick should generate stronger drift slip than dry driving'
  );
});

test('pedestrians patrol sidewalks, dodge speeding cars, and match findNearestNpc', () => {
  const world = buildWorldData();
  const npcs = createPedestrians(world, 18);
  assert.equal(npcs.length, 18);

  const first = npcs[0];
  const initialX = first.x;
  const initialZ = first.z;
  stepPedestrians(npcs, 0.5, 9999, 9999, 0, null);
  assert.ok(
    Math.hypot(first.x - initialX, first.z - initialZ) > 0.2,
    'walking NPC should advance along its sidewalk corridor'
  );

  // Simulate E36 rushing nearby -> dodge offset grows toward buildings
  const dodgeBefore = first.dodgeOffset;
  stepPedestrians(npcs, 0.4, first.x + 2.5, first.z, 18, null);
  assert.ok(first.dodgeOffset > dodgeBefore, 'NPC should step back when a fast car approaches');

  const hit = findNearestNpc(npcs, first.x + 1.5, first.z + 1.5, 4.5);
  assert.equal(hit?.id, first.id);
  const miss = findNearestNpc(npcs, 420, 420, 4.5);
  assert.equal(miss, null);
});

test('smarter AI traffic includes sedans/vans/coupes, brakes and honks when blocked', () => {
  const world = buildWorldData();
  const cars = createTrafficCars(world, 28);
  const types = new Set(cars.map((c) => c.archetype));
  assert.ok(types.has('sedan') && types.has('van') && types.has('coupe'), 'traffic must include all 3 body shapes');

  // Block lane directly ahead of car[0] and expect braking + horn
  const lead = cars[0];
  lead.honkCooldown = 0;
  const fwdX = -Math.sin(lead.heading);
  const fwdZ = -Math.cos(lead.heading);
  const res = stepTraffic(cars, 0.1, world, lead.x + fwdX * 8, lead.z + fwdZ * 8, 1.0);
  assert.equal(lead.isBraking, true, 'traffic car should engage brake lights when player blocks lane');
  assert.equal(res.honk, true, 'traffic car should honk when player blocks its lane');
});

test('Miami coastal overhaul populates causeway, beach props, palms, drains, and distant skyline', () => {
  const world = buildWorldData();
  assert.ok(world.causeway.endX > world.boundaryHalfSize + 200, 'causeway should span east bay');
  assert.ok(world.beach.maxX > world.causeway.endX, 'sandy beach should sit at east end of causeway');
  assert.ok(world.palmTrees.length >= 60, 'coastal city and beach should have dense palm trees');
  assert.ok(world.beachProps.some((p) => p.kind === 'umbrella'), 'beach should include umbrellas');
  assert.ok(world.beachProps.some((p) => p.kind === 'lounger'), 'beach should include loungers');
  assert.ok(world.stormDrains.length >= 20, 'streets should include storm drain grates');
  assert.ok(world.distantTowers.length >= 10, 'distant horizon skyline towers should be populated');

  const low = getQualitySettings('low', false);
  const med = getQualitySettings('medium', false);
  const high = getQualitySettings('high', false);
  assert.equal(low.puddlesEnabled, false);
  assert.equal(low.cloudsEnabled, false);
  assert.equal(low.waterQuality, 'flat');
  assert.ok(low.clearcoatStrength < high.clearcoatStrength);
  assert.equal(med.puddlesEnabled, true);
  assert.equal(high.puddlesEnabled, true);
  assert.equal(high.cloudsEnabled, true);
  assert.equal(high.waterQuality, 'ultra');
});

test('car drives seamlessly across east causeway bridge to Miami Beach and respects guardrails/shore', () => {
  const world = buildWorldData();
  const ext = { causeway: world.causeway, beach: world.beach };

  let car = createInitialCarState(world.boundaryHalfSize - 10, world.causeway.centerZ, -Math.PI * 0.5);
  car.vx = 32;
  for (let i = 0; i < 60; i++) {
    car = stepCarPhysics(car, { ...NO_INPUT, forward: true }, 1 / 60, world.colliders, world.boundaryHalfSize, world.roadCoords, 1.0, false, ext);
  }
  assert.ok(car.x > world.boundaryHalfSize + 15, `expected car to cross seawall onto bridge, got x=${car.x}`);
  assert.equal(car.surface, 'asphalt');

  let railCar = createInitialCarState(world.causeway.startX + 100, world.causeway.centerZ + world.causeway.halfWidth - 1.5, Math.PI);
  railCar.vz = 28;
  railCar = stepCarPhysics(railCar, { ...NO_INPUT, forward: true }, 0.05, world.colliders, world.boundaryHalfSize, world.roadCoords, 1.0, false, ext);
  assert.ok(railCar.z <= world.causeway.centerZ + world.causeway.halfWidth - 1.2, 'bridge guardrail must contain car');

  let sandCar = createInitialCarState(world.beach.minX + 80, 60, -Math.PI * 0.5);
  sandCar.vx = 18;
  sandCar = stepCarPhysics(sandCar, { ...NO_INPUT, forward: true }, 0.05, world.colliders, world.boundaryHalfSize, world.roadCoords, 1.0, false, ext);
  assert.equal(sandCar.surface, 'shoulder');
  assert.ok(sandCar.x <= world.beach.maxX - 10, 'beach shoreline must keep car out of deep water');
});

test('Intel UHD optimization enforces pixel ratio caps, shadow sizes, boost squat, and smooth return-to-center', () => {
  const low = getQualitySettings('low', false);
  const med = getQualitySettings('medium', false);
  const high = getQualitySettings('high', false);
  assert.equal(low.pixelRatioCap, 0.75);
  assert.equal(med.pixelRatioCap, 1.0);
  assert.equal(high.pixelRatioCap, 1.25);
  assert.equal(low.shadowsEnabled, false);
  assert.equal(med.shadowMapSize, 512);
  assert.equal(high.shadowMapSize, 1024);

  const world = buildWorldData();
  let normalAccel = createInitialCarState(0, 120, 0);
  let boostAccel = createInitialCarState(0, 120, 0);
  for (let i = 0; i < 40; i++) {
    normalAccel = stepCarPhysics(normalAccel, { ...NO_INPUT, forward: true }, 1 / 60, [], world.boundaryHalfSize, world.roadCoords);
    boostAccel = stepCarPhysics(boostAccel, { ...NO_INPUT, forward: true, boost: true }, 1 / 60, [], world.boundaryHalfSize, world.roadCoords);
  }
  assert.ok(boostAccel.pitch > normalAccel.pitch, 'boost acceleration must induce stronger rear squat');

  // Turn left briefly then release -> steerAngle should smoothly return toward zero
  let car = createInitialCarState(0, 120, 0);
  for (let i = 0; i < 30; i++) {
    car = stepCarPhysics(car, { ...NO_INPUT, forward: true, left: true }, 1 / 60, [], world.boundaryHalfSize, world.roadCoords);
  }
  const peakSteer = Math.abs(car.steerAngle);
  for (let i = 0; i < 20; i++) {
    car = stepCarPhysics(car, { ...NO_INPUT, forward: true }, 1 / 60, [], world.boundaryHalfSize, world.roadCoords);
  }
  assert.ok(Math.abs(car.steerAngle) < peakSteer * 0.25, 'steering should smoothly self-center when released');
});

test('Central City Park blocks contain zero buildings and West Coastal Hill samples smooth heights and normals', () => {
  const world = buildWorldData();
  assert.equal(world.park.blocks.length, 2);

  for (const b of world.buildings) {
    for (const pb of world.park.blocks) {
      const inside =
        b.x > pb.minX && b.x < pb.maxX && b.z > pb.minZ && b.z < pb.maxZ;
      assert.equal(inside, false, `Building ${b.id} must not spawn inside Central City Park`);
    }
  }

  // City ground height is flat 0
  assert.equal(sampleGroundHeight(0, 0), 0);
  assert.equal(sampleGroundHeight(-496, 0), 0);

  // Overlook sits around ~28m elevation with upward unit normal
  const ov = world.westHill.overlook;
  const ovH = sampleGroundHeight(ov.x, ov.z);
  assert.ok(ovH >= 24 && ovH <= 32, `Expected overlook height ~28m, got ${ovH}`);
  const ovN = sampleGroundNormal(ov.x, ov.z);
  assert.ok(Math.abs(Math.hypot(ovN.nx, ovN.ny, ovN.nz) - 1) < 1e-3, 'Ground normal must be unit length');
  assert.ok(ovN.ny > 0.75, 'Overlook pad normal should point upward');

  // Driving west from (-640, 0) crosses seawall gap onto touge road without getting blocked
  const ext = { causeway: world.causeway, beach: world.beach, westHill: world.westHill };
  let car = createInitialCarState(-640, 0, Math.PI * 0.5);
  car.vx = -28;
  for (let i = 0; i < 90; i++) {
    car = stepCarPhysics(car, { ...NO_INPUT, forward: true }, 1 / 60, world.colliders, world.boundaryHalfSize, world.roadCoords, 1.0, false, ext);
  }
  assert.ok(Number.isFinite(car.x) && Number.isFinite(car.groundY));
  assert.ok(car.x < -665, `Expected car to drive through west seawall gap onto hill, got x=${car.x}`);
  assert.ok(car.groundY > 0.05, `Expected positive hill ground elevation, got ${car.groundY}`);
});

test('Open-world missions handle Street Race, Store Robbery, and Car Delivery payouts cleanly', () => {
  const world = buildWorldData();
  const robberyMarker = world.missionMarkers.find((m) => m.kind === 'robbery')!;

  // 1. Street Race: start -> pass all gates -> cash reward & MISSION PASSED banner
  let race = startStreetRace(createInitialMissionState(), -160, 0);
  assert.equal(race.activeMission, 'race');
  assert.equal(race.rivals.length, 2);
  for (let i = 0; i < world.raceCheckpoints.length; i++) {
    const g = world.raceCheckpoints[i];
    race = stepMissions(race, 0.05, g.x, g.z, false, robberyMarker, world.raceCheckpoints);
  }
  assert.equal(race.activeMission, null);
  assert.ok(RACE_REWARDS.includes(race.cash), `Expected race cash payout in ${RACE_REWARDS}, got ${race.cash}`);
  assert.equal(race.banner?.title, 'MISSION PASSED');

  // 2. Store Robbery: hold-up timer -> 2 wanted stars + 2 police -> return to Garage banks $1,500
  let rob = startStoreRobbery(createInitialMissionState());
  assert.equal(rob.robberyActive, true);
  for (let i = 0; i < 60; i++) {
    rob = stepMissions(rob, ROBBERY_DURATION / 50, robberyMarker.x, robberyMarker.z, true, robberyMarker, world.raceCheckpoints);
  }
  assert.equal(rob.wantedStars, 2);
  assert.equal(rob.police.length, 2);
  assert.equal(rob.robberyLootPending, ROBBERY_REWARD);

  // Deliver loot to Garage Hub
  rob = stepMissions(rob, 0.05, GARAGE_CENTER.x, GARAGE_CENTER.z, false, robberyMarker, world.raceCheckpoints);
  assert.equal(rob.cash, ROBBERY_REWARD);
  assert.equal(rob.wantedStars, 0);
  assert.equal(rob.police.length, 0);
  assert.equal(rob.banner?.title, 'MISSION PASSED');

  // 3. Car Delivery / Chop Shop: steal coupe -> take damage -> deliver for scaled cash
  let deliv = startCarDelivery(createInitialMissionState());
  assert.equal(deliv.activeMission, 'delivery');
  assert.equal(deliv.deliveryStolen, true);
  deliv = applyDeliveryDamage(deliv, 0.5);
  assert.ok(deliv.deliveryHealth < 100 && deliv.deliveryHealth >= 10);
  const expectedPayout = computeDeliveryPayout(deliv.deliveryHealth);
  assert.ok(expectedPayout > 0 && expectedPayout < DELIVERY_REWARD);
  deliv = stepMissions(deliv, 0.05, GARAGE_CENTER.x, GARAGE_CENTER.z, false, robberyMarker, world.raceCheckpoints);
  assert.equal(deliv.cash, expectedPayout);
  assert.equal(deliv.activeMission, null);
  assert.equal(deliv.rareCoupeParked, true);
  assert.equal(deliv.banner?.title, 'MISSION PASSED');
});

test('Alive big city populates parked cars, street props, metro loop, taxis, buses, crowds, and districts', () => {
  const world = buildWorldData();
  assert.ok(world.parkedCars.length >= 40, 'avenues should have curb-parked cars');
  assert.ok(world.streetProps.some((p) => p.kind === 'bus_stop'), 'sidewalks should include bus stops');
  assert.ok(world.streetProps.some((p) => p.kind === 'cafe_table'), 'sidewalks should include cafe patio tables');
  assert.equal(world.metroLoop.stations.length, 4, 'elevated metro loop should have 4 stations');
  assert.ok(world.distantTowers.length >= 50, 'distant skyline rings should encircle the metropolis');

  const cars = createTrafficCars(world, 46);
  const archetypes = new Set(cars.map((c) => c.archetype));
  assert.ok(archetypes.has('taxi'), 'traffic must include yellow taxis');
  assert.ok(archetypes.has('bus'), 'traffic must include metro buses');

  const crowd = createPedestrians(world, 60);
  assert.equal(crowd.length, 60);
  assert.ok(crowd.some((n) => n.x > world.beach.minX + 55), 'crowds should populate Miami Beach');
  assert.ok(crowd.some((n) => n.z < -40 && Math.abs(n.x) > 20 && Math.abs(n.x) < 140), 'crowds should stroll Central Park');
  assert.ok(world.pier.endX > world.beach.maxX + 80, 'ocean pier should extend past Miami Beach');

  assert.equal(getDistrictName(0, 210), 'HUB 04 · Garage');
  assert.equal(getDistrictName(world.beach.minX + 40, 0), 'Miami Beach');
  assert.equal(getDistrictName(world.pier.wheelX, world.pier.wheelZ), 'Ocean Pier');
  assert.equal(getDistrictName(-80, -80), 'Central Park');
  assert.equal(getDistrictName(world.westHill.overlook.x, world.westHill.overlook.z), 'Skyline Overlook');
  assert.equal(getCompassLabel(0), 'N');
  assert.equal(getCompassLabel(-Math.PI / 2), 'E');
  assert.equal(getCompassLabel(Math.PI), 'S');
  assert.equal(getCompassLabel(Math.PI / 2), 'W');

  const sigZ = getTrafficLightState(0, 0, 'z');
  const sigX = getTrafficLightState(0, 0, 'x');
  assert.equal(sigZ, 'green');
  assert.equal(sigX, 'red');
});

test('Police pursuit supports building collision, evasion cooldown, and busted state', () => {
  const world = buildWorldData();
  const robberyMarker = world.missionMarkers.find((m) => m.kind === 'robbery')!;

  // Evade pursuit by staying far away from police cruisers
  let evade = startStoreRobbery(createInitialMissionState());
  for (let i = 0; i < 60; i++) {
    evade = stepMissions(evade, ROBBERY_DURATION / 50, robberyMarker.x, robberyMarker.z, true, robberyMarker, world.raceCheckpoints, world.colliders, 0);
  }
  assert.equal(evade.wantedStars, 2);
  evade = {
    ...evade,
    police: evade.police.map((p) => ({ ...p, x: 400, z: 400 })),
  };
  for (let i = 0; i < 20; i++) {
    evade = stepMissions(evade, EVADE_DURATION / 16, -200, -200, false, robberyMarker, world.raceCheckpoints, world.colliders, 25);
  }
  assert.equal(evade.wantedStars, 0);
  assert.equal(evade.cash, ROBBERY_REWARD);
  assert.equal(evade.banner?.title, 'HEAT EVADED');

  // Get busted when pinned at low speed by police cruiser
  let busted = startStoreRobbery(createInitialMissionState());
  busted = { ...busted, cash: 500 };
  for (let i = 0; i < 60; i++) {
    busted = stepMissions(busted, ROBBERY_DURATION / 50, robberyMarker.x, robberyMarker.z, true, robberyMarker, world.raceCheckpoints, world.colliders, 0);
  }
  busted = {
    ...busted,
    police: busted.police.map((p) => ({ ...p, x: 0, z: 100 })),
  };
  for (let i = 0; i < 12; i++) {
    busted = stepMissions(busted, BUST_DURATION / 10, 0, 100, false, robberyMarker, world.raceCheckpoints, world.colliders, 0);
  }
  assert.equal(busted.wantedStars, 0);
  assert.equal(busted.cash, 500 - BUST_FINE);
  assert.equal(busted.banner?.title, 'BUSTED');
});

test('Traffic cars have real mass-based momentum collisions and spinning wheel physics', () => {
  const world = buildWorldData();
  const cars = createTrafficCars(world, 64);
  const coupe = cars.find((c) => c.archetype === 'coupe')!;
  const bus = cars.find((c) => c.archetype === 'bus')!;
  assert.ok(bus.mass > coupe.mass * 5, 'bus must be much heavier than coupe');

  const hitCoupe = stepTraffic([coupe], 0.05, world, coupe.x + 1.0, coupe.z, 0, -35, 0, 1420);
  assert.equal(hitCoupe.hit, true);
  assert.ok(coupe.hitTimer > 0, 'rammed coupe should enter physics slide/recovery state');
  assert.ok(coupe.wheelSpin !== 0, 'moving car wheels should spin');

  const busCopy = { ...bus, hitTimer: 0 };
  const hitBus = stepTraffic([busCopy], 0.05, world, busCopy.x + 1.0, busCopy.z, 0, -35, 0, 1420);
  assert.equal(hitBus.hit, true);
  assert.ok(Math.abs(hitBus.impulseVx) >= Math.abs(hitCoupe.impulseVx) * 0.9, 'ramming heavy bus transfers strong rebound to player');
});
