import * as THREE from 'three';
import {
  createE36PlateTexture,
  createHeadlightPoolTexture,
  createRadialGlowTexture,
  createRoundelTexture,
} from './textures';

export interface CarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Object3D[]; // [FL, FR, RL, RR] spin containers
  frontPivots: THREE.Group[]; // [FL, FR] steer pivots
  brakeLightMat: THREE.MeshStandardMaterial;
  brakeGlowMat: THREE.MeshBasicMaterial;
  brakeRoadWashMat: THREE.MeshBasicMaterial;
  exhaustFlames: THREE.Mesh[];
  headlightPools: THREE.Mesh[];
  setHeadlightsOn: (on: boolean) => void;
  setCockpitVisible: (active: boolean) => void;
  setReflectionQuality: (clearcoatStrength: number, envMapIntensityMul: number) => void;
  setMirrorSkyColors: (horizonHex: number, zenithHex: number) => void;
  setPaintOverride: (colorHex: number | null) => void;
  updateCockpit: (
    steerAngle: number,
    speedKmh: number,
    rpm: number,
    gear: string,
    boostPct?: number
  ) => void;
  dispose: () => void;
}

/**
 * Builds a detailed 1990s BMW E36 M3 Coupe facing -Z, grounded at y = 0.
 * Signature cues:
 * - Boxy European wedge silhouette with long hood, crisp beltline & Hofmeister-kink C-pillar
 * - Twin BMW chrome-rimmed kidney grilles + hood & trunk roundel badges
 * - Glass E36 headlight housings with dual projector bowls & amber corner turn signals
 * - M3 front bumper with lower mesh intake, brake ducts, fog lights & lip splitter
 * - Teardrop twin-stalk M3 aero mirrors, black M body rub-strips & side skirts
 * - Classic two-piece boxy E36 taillights (crimson brake / amber-clear upper turn bar)
 * - European license plate ("M·E36 04") & LTW dual-upright motorsport rear wing
 * - Authentic offset twin left-side chrome exhaust tips (E36 M3 signature)
 * - Deep-dish motorsport 5-twin-spoke Style 24 wheels with visible red calipers
 */
export function buildCarRig(): CarRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // =========================================================================
  // MATERIALS (Classic Estoril Blue Metallic + rich glass/chrome/carbon trim)
  // =========================================================================
  const paintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x1663c7, // Iconic sunlit BMW Estoril Blue Metallic
      metalness: 0.68,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      reflectivity: 1.0,
      envMapIntensity: 1.45,
    })
  );

  const trimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x14171f, // Satin black M-trim rub strips / diffuser / splitter
      metalness: 0.32,
      roughness: 0.62,
    })
  );

  const interiorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x181b24,
      metalness: 0.1,
      roughness: 0.85,
    })
  );

  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6edf5,
      metalness: 0.96,
      roughness: 0.12,
      envMapIntensity: 1.5,
    })
  );

  const amberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.75,
      roughness: 0.25,
    })
  );

  const clearLensMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdce8f8,
      emissive: 0x94a3b8,
      emissiveIntensity: 0.25,
      roughness: 0.12,
      metalness: 0.2,
    })
  );

  const mBlueMat = track(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  const mNavyMat = track(new THREE.MeshBasicMaterial({ color: 0x1d4ed8 }));
  const mRedMat = track(new THREE.MeshBasicMaterial({ color: 0xef4444 }));

  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b1a2e,
      metalness: 0.26,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      reflectivity: 1.0,
      envMapIntensity: 1.9,
      transparent: true,
      opacity: 0.84,
    })
  );

  const tireMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x151820,
      metalness: 0.05,
      roughness: 0.9,
    })
  );

  const rimLipMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.92,
      roughness: 0.18,
    })
  );

  const rimSpokeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.82,
      roughness: 0.28,
    })
  );

  const caliperMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626, // Motorsport red calipers
      metalness: 0.3,
      roughness: 0.38,
    })
  );

  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfefce8,
      emissive: 0xfff3cc,
      emissiveIntensity: 3.4,
      roughness: 0.08,
    })
  );

  const fogLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfde68a,
      emissiveIntensity: 2.0,
      roughness: 0.12,
    })
  );

  const brakeLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xcc1111,
      emissive: 0xff0a0a,
      emissiveIntensity: 0.9,
      roughness: 0.16,
    })
  );

  const exhaustFlameMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const plateTex = track(createE36PlateTexture());
  const plateMat = track(
    new THREE.MeshBasicMaterial({
      map: plateTex,
    })
  );

  const roundelTex = track(createRoundelTexture());
  const roundelMat = track(
    new THREE.MeshBasicMaterial({
      map: roundelTex,
      transparent: true,
    })
  );

  // =========================================================================
  // 1. SOFT RADIAL CONTACT SHADOW
  // =========================================================================
  const shadowTex = track(createRadialGlowTexture('rgba(0,0,0,0.82)', 'rgba(0,0,0,0)'));
  const shadowGeo = track(new THREE.PlaneGeometry(3.45, 5.9));
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.038;
  root.add(contactShadow);

  // =========================================================================
  // 2. E36 LOWER CHASSIS BODY (Crisp boxy 90s coupe wedge, long hood, flat deck)
  // =========================================================================
  const hullShape = new THREE.Shape();
  // +X in shape maps to -Z (front nose) after rotateY(Math.PI/2)
  hullShape.moveTo(-2.14, 0.24); // rear bumper bottom
  hullShape.lineTo(2.14, 0.23);  // front bumper bottom
  hullShape.lineTo(2.22, 0.42);  // lower bumper face
  hullShape.lineTo(2.16, 0.72);  // sharp E36 nose header panel
  hullShape.lineTo(0.86, 0.85);  // long flat sloped E36 hood
  hullShape.lineTo(-1.12, 0.90); // crisp shoulder / beltline crease
  hullShape.lineTo(-2.14, 0.88); // boxy rear trunk deck edge
  hullShape.lineTo(-2.22, 0.56); // vertical rear tail panel
  hullShape.lineTo(-2.18, 0.28); // rear bumper tucked edge
  hullShape.closePath();

  const hullGeo = track(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: 1.66,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.04,
      bevelSegments: 2,
    })
  );
  hullGeo.translate(0, 0, -0.83);
  hullGeo.rotateY(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, paintMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  bodyGroup.add(hull);

  // Subtle raised E36 hood center power bulge / crease lines
  const hoodBulgeGeo = track(new THREE.BoxGeometry(0.92, 0.032, 1.32));
  const hoodBulge = new THREE.Mesh(hoodBulgeGeo, paintMat);
  hoodBulge.position.set(0, 0.825, -1.42);
  hoodBulge.rotation.x = 0.098;
  bodyGroup.add(hoodBulge);

  // Black M3 wheel-arch flare accents & subtle dark wheel wells behind tires
  const wellGeo = track(new THREE.BoxGeometry(0.32, 0.52, 0.84));
  const wellPositions: [number, number, number][] = [
    [-0.78, 0.42, -1.35],
    [0.78, 0.42, -1.35],
    [-0.78, 0.42, 1.35],
    [0.78, 0.42, 1.35],
  ];
  for (const [wx, wy, wz] of wellPositions) {
    const well = new THREE.Mesh(wellGeo, trimMat);
    well.position.set(wx, wy, wz);
    bodyGroup.add(well);
  }

  // Signature black E36 M3 side body molding ("rub strip") along both doors + tiny M badge
  const rubGeo = track(new THREE.BoxGeometry(0.055, 0.075, 2.38));
  const mBadgeGeo = track(new THREE.BoxGeometry(0.06, 0.055, 0.038));
  for (const sx of [-0.885, 0.885]) {
    const rub = new THREE.Mesh(rubGeo, trimMat);
    rub.position.set(sx, 0.56, 0.05);
    bodyGroup.add(rub);

    // Classic tri-color motorsport stripe accent on front door molding
    const b1 = new THREE.Mesh(mBadgeGeo, mBlueMat);
    b1.position.set(sx, 0.56, -0.62);
    bodyGroup.add(b1);
    const b2 = new THREE.Mesh(mBadgeGeo, mNavyMat);
    b2.position.set(sx, 0.56, -0.58);
    bodyGroup.add(b2);
    const b3 = new THREE.Mesh(mBadgeGeo, mRedMat);
    b3.position.set(sx, 0.56, -0.54);
    bodyGroup.add(b3);

    // Amber front fender side-repeater blinker
    const rep = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.035, 0.11)), amberMat);
    rep.position.set(sx, 0.65, -0.82);
    bodyGroup.add(rep);
  }

  // Sculpted M3 side skirts (pinched lower rocker aero)
  const skirtGeo = track(new THREE.BoxGeometry(0.15, 0.13, 1.98));
  for (const sx of [-0.86, 0.86]) {
    const skirt = new THREE.Mesh(skirtGeo, paintMat);
    skirt.position.set(sx, 0.25, 0.0);
    bodyGroup.add(skirt);

    const skirtLip = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.04, 2.02)), trimMat);
    skirtLip.position.set(sx, 0.20, 0.0);
    bodyGroup.add(skirtLip);
  }

  // =========================================================================
  // 3. E36 COUPE GREENHOUSE (Hofmeister Kink C-Pillar + Interior Silhouette)
  // =========================================================================
  const interiorBox = new THREE.Mesh(track(new THREE.BoxGeometry(1.36, 0.34, 1.48)), interiorMat);
  interiorBox.position.set(0, 0.94, 0.18);
  bodyGroup.add(interiorBox);

  // Twin bucket seat headrests visible through tinted glass
  const headrestGeo = track(new THREE.BoxGeometry(0.28, 0.22, 0.12));
  for (const sx of [-0.34, 0.34]) {
    const hr = new THREE.Mesh(headrestGeo, interiorMat);
    hr.position.set(sx, 1.15, 0.12);
    bodyGroup.add(hr);
  }

  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.38, 0.86); // bottom of rear window (Hofmeister kink base)
  cabinShape.lineTo(0.80, 0.84);  // windshield cowl
  cabinShape.lineTo(0.16, 1.33);  // top of windshield
  cabinShape.lineTo(-0.88, 1.32); // crisp flat E36 roof rear edge
  cabinShape.closePath();

  const cabinGeo = track(
    new THREE.ExtrudeGeometry(cabinShape, {
      depth: 1.42,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.03,
      bevelSegments: 2,
    })
  );
  cabinGeo.translate(0, 0, -0.71);
  cabinGeo.rotateY(Math.PI / 2);
  const cabin = new THREE.Mesh(cabinGeo, glassMat);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  // Painted roof panel
  const roof = new THREE.Mesh(track(new THREE.BoxGeometry(1.36, 0.07, 1.1)), paintMat);
  roof.position.set(0, 1.35, 0.34);
  bodyGroup.add(roof);

  // Painted A-pillars, thin B-pillars, and chunky classic E36 C-pillars
  const aPillarGeo = track(new THREE.BoxGeometry(0.08, 0.56, 0.08));
  const bPillarGeo = track(new THREE.BoxGeometry(0.05, 0.44, 0.08));
  const cPillarGeo = track(new THREE.BoxGeometry(0.09, 0.56, 0.24));
  for (const sx of [-0.73, 0.73]) {
    const ap = new THREE.Mesh(aPillarGeo, paintMat);
    ap.position.set(sx, 1.1, -0.46);
    ap.rotation.x = 0.86;
    bodyGroup.add(ap);

    const bp = new THREE.Mesh(bPillarGeo, trimMat);
    bp.position.set(sx, 1.12, 0.20);
    bodyGroup.add(bp);

    const cp = new THREE.Mesh(cPillarGeo, paintMat);
    cp.position.set(sx, 1.10, 1.06);
    cp.rotation.x = -0.82;
    bodyGroup.add(cp);
  }

  // Twin-stalk iconic E36 M3 teardrop aero side mirrors
  for (const sx of [-1, 1]) {
    const mirrorCap = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.11, 0.14)), paintMat);
    mirrorCap.position.set(sx * 0.94, 0.96, -0.56);
    bodyGroup.add(mirrorCap);

    const upperStalk = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.03, 0.05)), trimMat);
    upperStalk.position.set(sx * 0.82, 0.99, -0.54);
    bodyGroup.add(upperStalk);
    const lowerStalk = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.03, 0.05)), trimMat);
    lowerStalk.position.set(sx * 0.82, 0.93, -0.54);
    bodyGroup.add(lowerStalk);
  }

  // =========================================================================
  // 4. ICONIC E36 FRONT FASCIA (Twin Kidney Grilles, Dual Glass Lights, M3 Bumper)
  // =========================================================================
  // M3 black nose rub strips + lower aggressive intake bumper
  const fBumperRub = new THREE.Mesh(track(new THREE.BoxGeometry(1.76, 0.07, 0.09)), trimMat);
  fBumperRub.position.set(0, 0.50, -2.23);
  bodyGroup.add(fBumperRub);

  const fIntake = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 0.18, 0.08)), trimMat);
  fIntake.position.set(0, 0.34, -2.22);
  bodyGroup.add(fIntake);

  // Lower M3 front splitter lip
  const splitter = new THREE.Mesh(track(new THREE.BoxGeometry(1.86, 0.055, 0.42)), trimMat);
  splitter.position.set(0, 0.21, -2.12);
  bodyGroup.add(splitter);

  // Side brake cooling ducts + rectangular fog lights
  for (const sx of [-0.66, 0.66]) {
    const fog = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.09, 0.07)), fogLightMat);
    fog.position.set(sx, 0.35, -2.23);
    bodyGroup.add(fog);
  }

  // Twin BMW Kidney Grilles (chrome outer ring + dark slatted core)
  const kidneyFrameGeo = track(new THREE.BoxGeometry(0.30, 0.16, 0.06));
  const kidneyCoreGeo = track(new THREE.BoxGeometry(0.24, 0.12, 0.07));
  for (const sx of [-0.18, 0.18]) {
    const frame = new THREE.Mesh(kidneyFrameGeo, chromeMat);
    frame.position.set(sx, 0.64, -2.21);
    bodyGroup.add(frame);

    const core = new THREE.Mesh(kidneyCoreGeo, trimMat);
    core.position.set(sx, 0.64, -2.215);
    bodyGroup.add(core);
  }

  // Hood roundel badge
  const roundelGeo = track(new THREE.CircleGeometry(0.055, 16));
  const hoodBadge = new THREE.Mesh(roundelGeo, roundelMat);
  hoodBadge.rotation.x = -Math.PI / 2 + 0.1;
  hoodBadge.position.set(0, 0.77, -2.02);
  bodyGroup.add(hoodBadge);

  // Classic boxy E36 glass headlight housings (2 round projectors + amber outer turn corner)
  const hlHousingGeo = track(new THREE.BoxGeometry(0.46, 0.15, 0.07));
  const projLensGeo = track(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12));
  projLensGeo.rotateX(Math.PI / 2);
  const hlCornerGeo = track(new THREE.BoxGeometry(0.11, 0.15, 0.075));

  for (const sx of [-1, 1]) {
    const housing = new THREE.Mesh(hlHousingGeo, trimMat);
    housing.position.set(sx * 0.56, 0.64, -2.205);
    bodyGroup.add(housing);

    // Dual circular projector bowls
    for (const off of [-0.085, 0.085]) {
      const bowl = new THREE.Mesh(projLensGeo, headlightMat);
      bowl.position.set(sx * 0.56 + off, 0.64, -2.238);
      bodyGroup.add(bowl);
    }

    // Outer amber corner turn signal
    const corner = new THREE.Mesh(hlCornerGeo, amberMat);
    corner.position.set(sx * 0.80, 0.64, -2.19);
    bodyGroup.add(corner);
  }

  // =========================================================================
  // 5. REAR FASCIA (Classic E36 Boxy Taillights, Euro Plate, LTW Wing, Left-Side Twin Exhaust)
  // =========================================================================
  // Rear bumper rub strip + matte black M3 diffuser
  const rBumperRub = new THREE.Mesh(track(new THREE.BoxGeometry(1.76, 0.07, 0.09)), trimMat);
  rBumperRub.position.set(0, 0.50, 2.24);
  bodyGroup.add(rBumperRub);

  const diffuser = new THREE.Mesh(track(new THREE.BoxGeometry(1.76, 0.22, 0.24)), trimMat);
  diffuser.position.set(0, 0.30, 2.16);
  bodyGroup.add(diffuser);

  // Classic two-piece E36 boxy taillights (red lower/inner brake + clear/amber upper outer bar)
  const tlLowerGeo = track(new THREE.BoxGeometry(0.56, 0.125, 0.09));
  const tlUpperClearGeo = track(new THREE.BoxGeometry(0.32, 0.065, 0.092));
  const tlUpperAmberGeo = track(new THREE.BoxGeometry(0.24, 0.065, 0.092));

  for (const sx of [-1, 1]) {
    // Crimson lower brake lamps
    const lower = new THREE.Mesh(tlLowerGeo, brakeLightMat);
    lower.position.set(sx * 0.54, 0.68, 2.24);
    bodyGroup.add(lower);

    // Clear inner reverse strip
    const clr = new THREE.Mesh(tlUpperClearGeo, clearLensMat);
    clr.position.set(sx * 0.42, 0.77, 2.24);
    bodyGroup.add(clr);

    // Amber outer turn signal block
    const amb = new THREE.Mesh(tlUpperAmberGeo, amberMat);
    amb.position.set(sx * 0.70, 0.77, 2.24);
    bodyGroup.add(amb);
  }

  // European license plate ("M·E36 04") centered between taillights
  const plate = new THREE.Mesh(track(new THREE.PlaneGeometry(0.54, 0.145)), plateMat);
  plate.position.set(0, 0.68, 2.288);
  bodyGroup.add(plate);

  // Trunk roundel badge above license plate
  const trunkBadge = new THREE.Mesh(roundelGeo, roundelMat);
  trunkBadge.scale.setScalar(0.88);
  trunkBadge.position.set(0, 0.82, 2.282);
  bodyGroup.add(trunkBadge);

  // Subtle Motorsport M badge on right trunk lid
  for (let i = 0; i < 3; i++) {
    const mStripe = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.035, 0.038, 0.03)),
      i === 0 ? mBlueMat : i === 1 ? mNavyMat : mRedMat
    );
    mStripe.position.set(0.58 + i * 0.036, 0.835, 2.27);
    bodyGroup.add(mStripe);
  }

  // Classic E36 M3 LTW Rear Wing (twin sculpted uprights + crisp airfoil blade)
  const wingBlade = new THREE.Mesh(track(new THREE.BoxGeometry(1.78, 0.055, 0.30)), paintMat);
  wingBlade.position.set(0, 1.19, 1.98);
  wingBlade.rotation.x = -0.10;
  wingBlade.castShadow = true;
  bodyGroup.add(wingBlade);

  const gurneyFlap = new THREE.Mesh(track(new THREE.BoxGeometry(1.78, 0.045, 0.05)), trimMat);
  gurneyFlap.position.set(0, 1.225, 2.11);
  bodyGroup.add(gurneyFlap);

  const wingEndGeo = track(new THREE.BoxGeometry(0.05, 0.14, 0.33));
  for (const sx of [-0.89, 0.89]) {
    const end = new THREE.Mesh(wingEndGeo, paintMat);
    end.position.set(sx, 1.18, 1.98);
    bodyGroup.add(end);
  }

  const strutGeo = track(new THREE.BoxGeometry(0.085, 0.31, 0.17));
  for (const sx of [-0.48, 0.48]) {
    const strut = new THREE.Mesh(strutGeo, paintMat);
    strut.position.set(sx, 1.03, 1.96);
    bodyGroup.add(strut);
  }

  // Vivid crimson brake-light glow halos + subtle wet-asphalt red wash behind bumper
  const brakeGlowTex = track(
    createRadialGlowTexture('rgba(255, 34, 34, 0.9)', 'rgba(220, 12, 12, 0.0)')
  );
  const brakeGlowMat = track(
    new THREE.MeshBasicMaterial({
      map: brakeGlowTex,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const haloGeo = track(new THREE.PlaneGeometry(0.95, 0.48));
  for (const sx of [-0.56, 0.56]) {
    const halo = new THREE.Mesh(haloGeo, brakeGlowMat);
    halo.position.set(sx, 0.69, 2.34);
    bodyGroup.add(halo);
  }

  const brakeRoadWashMat = track(
    new THREE.MeshBasicMaterial({
      map: brakeGlowTex,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    })
  );
  const washGeo = track(new THREE.PlaneGeometry(4.0, 5.2));
  washGeo.rotateX(-Math.PI / 2);
  const brakeRoadWash = new THREE.Mesh(washGeo, brakeRoadWashMat);
  brakeRoadWash.position.set(0, 0.052, 4.1);
  root.add(brakeRoadWash);

  // Authentic E36 M3 offset LEFT-SIDE twin chrome exhaust tips + boost flame cones
  const pipeGeo = track(new THREE.CylinderGeometry(0.062, 0.072, 0.28, 12));
  pipeGeo.rotateX(Math.PI / 2);
  const flameGeo = track(new THREE.ConeGeometry(0.075, 0.95, 8));
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.48);

  const exhaustFlames: THREE.Mesh[] = [];
  for (const sx of [-0.58, -0.41]) {
    const pipe = new THREE.Mesh(pipeGeo, chromeMat);
    pipe.position.set(sx, 0.28, 2.24);
    bodyGroup.add(pipe);

    const flame = new THREE.Mesh(flameGeo, exhaustFlameMat);
    flame.position.set(sx, 0.28, 2.34);
    flame.visible = false;
    bodyGroup.add(flame);
    exhaustFlames.push(flame);
  }

  // =========================================================================
  // 6. GROUND-PROJECTED HEADLIGHT POOLS (fast night lighting)
  // =========================================================================
  const poolTex = track(createHeadlightPoolTexture());
  const poolGeo = track(new THREE.PlaneGeometry(6.0, 22));
  const poolMat = track(
    new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    })
  );
  const headlightPools: THREE.Mesh[] = [];
  for (const sx of [-0.58, 0.58]) {
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(sx, 0.055, -13.0);
    root.add(pool);
    headlightPools.push(pool);
  }

  // =========================================================================
  // 7. DEEP-DISH MOTORSPORT STYLE 24 / 5-TWIN-SPOKE WHEELS + RED CALIPERS
  // =========================================================================
  const tireGeo = track(new THREE.CylinderGeometry(0.34, 0.34, 0.27, 18));
  tireGeo.rotateZ(Math.PI / 2);
  const lipGeo = track(new THREE.CylinderGeometry(0.245, 0.245, 0.285, 16));
  lipGeo.rotateZ(Math.PI / 2);
  const hubGeo = track(new THREE.CylinderGeometry(0.18, 0.18, 0.24, 12));
  hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = track(new THREE.BoxGeometry(0.295, 0.045, 0.44));
  const centerCapGeo = track(new THREE.CylinderGeometry(0.06, 0.06, 0.305, 10));
  centerCapGeo.rotateZ(Math.PI / 2);
  const caliperGeo = track(new THREE.BoxGeometry(0.12, 0.16, 0.14));

  const wheelPositions: [number, number, number, boolean][] = [
    [-0.87, 0.34, -1.35, true],  // FL
    [0.87, 0.34, -1.35, true],   // FR
    [-0.89, 0.34, 1.35, false],  // RL
    [0.89, 0.34, 1.35, false],   // RR
  ];

  const wheels: THREE.Object3D[] = [];
  const frontPivots: THREE.Group[] = [];

  for (const [wx, wy, wz, isFront] of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz);
    root.add(pivot);
    if (isFront) frontPivots.push(pivot);

    // Visible motorsport red brake caliper inside the rim
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(wx < 0 ? 0.04 : -0.04, 0.03, 0.15);
    pivot.add(caliper);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spinGroup.add(tire);

    // Polished silver outer dish lip
    const lip = new THREE.Mesh(lipGeo, rimLipMat);
    spinGroup.add(lip);

    // Recessed inner dark barrel
    const barrel = new THREE.Mesh(hubGeo, trimMat);
    spinGroup.add(barrel);

    // Twin-spoke Style 24 star pattern
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(spokeGeo, rimSpokeMat);
      spoke.rotation.x = (s * Math.PI) / 3;
      spinGroup.add(spoke);
    }

    const cap = new THREE.Mesh(centerCapGeo, rimLipMat);
    spinGroup.add(cap);

    pivot.add(spinGroup);
    wheels.push(spinGroup);
  }

  // =========================================================================
  // 8. DETAILED 1ST-PERSON BMW E36 M3 COCKPIT (Driver-angled console, stitched
  //    leather wheel, air vents, sky-tinted mirror, dash reflection, glowing orange needles)
  // =========================================================================
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  bodyGroup.add(cockpitGroup);

  const dashMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x151820,
      metalness: 0.08,
      roughness: 0.88,
    })
  );
  const dashTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x262c38,
      metalness: 0.28,
      roughness: 0.48,
    })
  );
  const ventSlatsMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0c0e13,
      metalness: 0.3,
      roughness: 0.65,
    })
  );
  const consoleGlowMat = track(new THREE.MeshBasicMaterial({ color: 0xff7a18 }));
  const hazardRedMat = track(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const acGreenMat = track(new THREE.MeshBasicMaterial({ color: 0x22c55e }));

  // Cockpit-only front hood deck & dark floor (exterior solid hull is hidden in cockpit mode so zero geometry slices through the dash/wheel/console!)
  const cockpitHood = new THREE.Mesh(track(new THREE.BoxGeometry(1.74, 0.08, 1.44)), paintMat);
  cockpitHood.position.set(0, 0.78, -1.52);
  cockpitHood.rotation.x = 0.092;
  cockpitGroup.add(cockpitHood);

  const cockpitFloor = new THREE.Mesh(track(new THREE.BoxGeometry(1.48, 0.06, 1.8)), dashMat);
  cockpitFloor.position.set(0, 0.44, -0.05);
  cockpitGroup.add(cockpitFloor);

  // Sculpted upper dashboard pad & passenger cowl sweeping cleanly under windshield
  const dashUpper = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 0.115, 0.46)), dashMat);
  dashUpper.position.set(0, 0.83, -0.58);
  cockpitGroup.add(dashUpper);

  // Lower knee bolster under steering column
  const kneeBolster = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.22, 0.26)), dashMat);
  kneeBolster.position.set(-0.36, 0.68, -0.5);
  cockpitGroup.add(kneeBolster);

  // Iconic driver-angled E36 center console stack (tilted cleanly toward left-hand driver!)
  const consoleGroup = new THREE.Group();
  consoleGroup.position.set(0.08, 0.80, -0.45);
  consoleGroup.rotation.y = -0.34; // negative Y angles +Z face toward the LHD driver (-X)
  cockpitGroup.add(consoleGroup);

  const dashCenter = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.29, 0.32)), dashMat);
  consoleGroup.add(dashCenter);

  // Upper center dual louvered air vents
  for (const vx of [-0.09, 0.09]) {
    const ventFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.145, 0.052, 0.025)), ventSlatsMat);
    ventFrame.position.set(vx, 0.105, 0.16);
    consoleGroup.add(ventFrame);
    for (const sy of [-0.012, 0.012]) {
      const slat = new THREE.Mesh(track(new THREE.BoxGeometry(0.125, 0.008, 0.03)), dashTrimMat);
      slat.position.set(vx, 0.105 + sy, 0.164);
      consoleGroup.add(slat);
    }
  }

  // Amber OBC digital clock / trip computer LCD screen
  const obcFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.29, 0.054, 0.022)), ventSlatsMat);
  obcFrame.position.set(0, 0.032, 0.16);
  consoleGroup.add(obcFrame);
  const obcStrip = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.034, 0.016)), consoleGlowMat);
  obcStrip.position.set(0, 0.032, 0.168);
  consoleGroup.add(obcStrip);

  // Rotary climate dials + hazard/AC indicator micro buttons
  for (const dx of [-0.11, 0, 0.11]) {
    const dial = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.024, 0.02, 12)), dashTrimMat);
    dial.rotation.x = Math.PI * 0.5;
    dial.position.set(dx, -0.042, 0.165);
    consoleGroup.add(dial);
    const ring = new THREE.Mesh(track(new THREE.BoxGeometry(0.006, 0.016, 0.024)), consoleGlowMat);
    ring.position.set(dx, -0.042, 0.172);
    consoleGroup.add(ring);
  }
  const hazardBtn = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.016, 0.014)), hazardRedMat);
  hazardBtn.position.set(-0.08, -0.095, 0.166);
  consoleGroup.add(hazardBtn);
  const acBtn = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.016, 0.014)), acGreenMat);
  acBtn.position.set(0.08, -0.095, 0.166);
  consoleGroup.add(acBtn);

  // Lower center tunnel & leather gear boot hint
  const tunnel = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.12, 0.62)), dashMat);
  tunnel.position.set(0.03, 0.56, -0.14);
  cockpitGroup.add(tunnel);
  const shiftStalk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.01, 0.012, 0.12, 8)), dashTrimMat);
  shiftStalk.position.set(-0.02, 0.68, -0.22);
  cockpitGroup.add(shiftStalk);
  const shiftKnob = new THREE.Mesh(track(new THREE.SphereGeometry(0.024, 10, 8)), dashTrimMat);
  shiftKnob.position.set(-0.02, 0.745, -0.22);
  cockpitGroup.add(shiftKnob);

  // Driver-side left air vent near door card
  const leftVent = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.056, 0.03)), ventSlatsMat);
  leftVent.position.set(-0.60, 0.855, -0.37);
  leftVent.rotation.y = 0.22;
  cockpitGroup.add(leftVent);
  const rightVent = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.056, 0.03)), ventSlatsMat);
  rightVent.position.set(0.56, 0.855, -0.39);
  rightVent.rotation.y = -0.18;
  cockpitGroup.add(rightVent);

  // Instrument cluster arched binnacle hood framing the backlit dials
  const binnacle = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.048, 0.23)), dashMat);
  binnacle.position.set(-0.36, 1.02, -0.49);
  cockpitGroup.add(binnacle);
  for (const sx of [-0.225, 0.225]) {
    const cheek = new THREE.Mesh(track(new THREE.BoxGeometry(0.024, 0.16, 0.2)), dashMat);
    cheek.position.set(-0.36 + sx, 0.94, -0.48);
    cockpitGroup.add(cheek);
  }

  // High-res 512x192 live backlit amber BMW analog/digital gauge cluster canvas
  const gaugeCanvas = document.createElement('canvas');
  gaugeCanvas.width = 512;
  gaugeCanvas.height = 192;
  const gaugeCtx = gaugeCanvas.getContext('2d')!;
  const gaugeTex = track(new THREE.CanvasTexture(gaugeCanvas));
  gaugeTex.colorSpace = THREE.SRGBColorSpace;
  const gaugeMat = track(
    new THREE.MeshBasicMaterial({
      map: gaugeTex,
    })
  );
  const gaugePlane = new THREE.Mesh(track(new THREE.PlaneGeometry(0.41, 0.155)), gaugeMat);
  gaugePlane.position.set(-0.36, 0.935, -0.388);
  cockpitGroup.add(gaugePlane);

  // Procedural stitched leather canvas texture for steering wheel rim
  const leatherCanvas = document.createElement('canvas');
  leatherCanvas.width = 128;
  leatherCanvas.height = 32;
  const lctx = leatherCanvas.getContext('2d')!;
  lctx.fillStyle = '#12151c';
  lctx.fillRect(0, 0, 128, 32);
  for (let i = 0; i < 420; i++) {
    const gx = (i * 47) % 128;
    const gy = (i * 23) % 32;
    lctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.22)';
    lctx.fillRect(gx, gy, 2, 2);
  }
  // Subtle motorsport M-style cross stitching down inner seam
  for (let x = 2; x < 128; x += 6) {
    lctx.fillStyle = (x / 6) % 3 === 0 ? '#3b82f6' : (x / 6) % 3 === 1 ? '#ef4444' : '#94a3b8';
    lctx.fillRect(x, 14, 3, 2);
    lctx.fillRect(x + 1, 17, 3, 1);
  }
  const leatherTex = track(new THREE.CanvasTexture(leatherCanvas));
  leatherTex.wrapS = THREE.RepeatWrapping;
  leatherTex.wrapT = THREE.RepeatWrapping;
  leatherTex.repeat.set(8, 1);
  leatherTex.colorSpace = THREE.SRGBColorSpace;

  // Steering column stalk + rotating 3-spoke E36 M-sport stitched leather wheel
  const colShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.042, 0.052, 0.22, 10)), dashTrimMat);
  colShaft.rotation.x = Math.PI / 2 - 0.16;
  colShaft.position.set(-0.36, 0.83, -0.36);
  cockpitGroup.add(colShaft);

  // Turn signal & wiper stalks
  for (const sx of [-1, 1]) {
    const stalk = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.014, 0.014)), dashTrimMat);
    stalk.position.set(-0.36 + sx * 0.095, 0.845, -0.32);
    stalk.rotation.z = sx * 0.14;
    cockpitGroup.add(stalk);
  }

  const steeringWheelPivot = new THREE.Group();
  steeringWheelPivot.position.set(-0.36, 0.80, -0.22);
  steeringWheelPivot.rotation.x = -0.18;
  cockpitGroup.add(steeringWheelPivot);

  const wheelRimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: leatherTex,
      metalness: 0.08,
      roughness: 0.72,
    })
  );
  const wheelRim = new THREE.Mesh(track(new THREE.TorusGeometry(0.135, 0.0175, 12, 32)), wheelRimMat);
  steeringWheelPivot.add(wheelRim);

  // Subtle 12-o'clock motorsport centering stripe (slim so it never obscures digital gear readout)
  const topMarker = new THREE.Mesh(track(new THREE.BoxGeometry(0.011, 0.018, 0.04)), mBlueMat);
  topMarker.position.set(0, 0.135, 0);
  steeringWheelPivot.add(topMarker);

  // Center airbag pad + BMW roundel
  const hornPad = new THREE.Mesh(track(new THREE.BoxGeometry(0.096, 0.076, 0.032)), dashTrimMat);
  steeringWheelPivot.add(hornPad);
  const wheelBadge = new THREE.Mesh(track(new THREE.CircleGeometry(0.021, 16)), roundelMat);
  wheelBadge.position.set(0, 0, 0.019);
  steeringWheelPivot.add(wheelBadge);

  // Three sculpted spokes
  const spokeL = new THREE.Mesh(track(new THREE.BoxGeometry(0.096, 0.028, 0.022)), dashTrimMat);
  spokeL.position.set(-0.088, -0.01, 0);
  steeringWheelPivot.add(spokeL);
  const spokeR = new THREE.Mesh(track(new THREE.BoxGeometry(0.096, 0.028, 0.022)), dashTrimMat);
  spokeR.position.set(0.088, -0.01, 0);
  steeringWheelPivot.add(spokeR);
  const spokeB = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.105, 0.022)), dashTrimMat);
  spokeB.position.set(0, -0.082, 0);
  steeringWheelPivot.add(spokeB);

  // Interior windshield header bar, A-pillar trim & center rearview mirror with sky gradient glass
  const headerBar = new THREE.Mesh(track(new THREE.BoxGeometry(1.38, 0.055, 0.12)), dashMat);
  headerBar.position.set(0, 1.325, -0.34);
  cockpitGroup.add(headerBar);

  const rvMirrorHousing = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.058, 0.026)), dashTrimMat);
  rvMirrorHousing.position.set(0.0, 1.255, -0.35);
  cockpitGroup.add(rvMirrorHousing);
  const rvStem = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.068, 0.018)), dashTrimMat);
  rvStem.position.set(0.0, 1.298, -0.345);
  cockpitGroup.add(rvStem);

  const mirrorCanvas = document.createElement('canvas');
  mirrorCanvas.width = 128;
  mirrorCanvas.height = 36;
  const mirrorCtx = mirrorCanvas.getContext('2d')!;
  const mirrorTex = track(new THREE.CanvasTexture(mirrorCanvas));
  mirrorTex.colorSpace = THREE.SRGBColorSpace;
  const mirrorGlass = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.20, 0.044)),
    track(new THREE.MeshBasicMaterial({ map: mirrorTex }))
  );
  mirrorGlass.position.set(0.0, 1.255, -0.335);
  cockpitGroup.add(mirrorGlass);

  const setMirrorSkyColors = (horizonHex: number, zenithHex: number): void => {
    const zHex = '#' + zenithHex.toString(16).padStart(6, '0');
    const hHex = '#' + horizonHex.toString(16).padStart(6, '0');
    const grad = mirrorCtx.createLinearGradient(0, 0, 0, 36);
    grad.addColorStop(0, zHex);
    grad.addColorStop(0.55, hHex);
    grad.addColorStop(0.58, '#1f2937');
    grad.addColorStop(1, '#0b1120');
    mirrorCtx.fillStyle = grad;
    mirrorCtx.fillRect(0, 0, 128, 36);
    // Subtle rear-window silhouette & distant taillight dots
    mirrorCtx.fillStyle = 'rgba(255,255,255,0.08)';
    mirrorCtx.fillRect(0, 0, 128, 6);
    mirrorCtx.fillStyle = 'rgba(15,23,42,0.45)';
    mirrorCtx.fillRect(14, 18, 100, 18);
    mirrorTex.needsUpdate = true;
  };
  setMirrorSkyColors(0xbde0f5, 0x1356b0);

  // Subtle translucent dashboard reflection sheen across lower windshield
  const dashReflCanvas = document.createElement('canvas');
  dashReflCanvas.width = 256;
  dashReflCanvas.height = 64;
  const rctx = dashReflCanvas.getContext('2d')!;
  const rgrad = rctx.createLinearGradient(0, 64, 0, 0);
  rgrad.addColorStop(0, 'rgba(215, 232, 255, 0.14)');
  rgrad.addColorStop(0.45, 'rgba(215, 232, 255, 0.05)');
  rgrad.addColorStop(1, 'rgba(215, 232, 255, 0.0)');
  rctx.fillStyle = rgrad;
  rctx.fillRect(0, 0, 256, 64);
  // Ghost reflections of the upper dash vents
  rctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  rctx.fillRect(26, 44, 54, 8);
  rctx.fillRect(108, 46, 48, 6);
  const dashReflTex = track(new THREE.CanvasTexture(dashReflCanvas));
  dashReflTex.colorSpace = THREE.SRGBColorSpace;
  const dashReflPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.32, 0.28)),
    track(
      new THREE.MeshBasicMaterial({
        map: dashReflTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    )
  );
  dashReflPlane.position.set(0, 0.99, -0.58);
  dashReflPlane.rotation.x = -0.32;
  cockpitGroup.add(dashReflPlane);

  // Interior door cards framing peripheral view
  for (const sx of [-0.71, 0.71]) {
    const doorCard = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.34, 1.05)), dashMat);
    doorCard.position.set(sx, 0.78, -0.1);
    cockpitGroup.add(doorCard);
  }

  let lastGaugeKey = '';
  const updateCockpit = (
    steerAngle: number,
    speedKmh: number,
    rpm: number,
    gear: string,
    boostPct = 100
  ): void => {
    steeringWheelPivot.rotation.z = steerAngle * 5.2;

    const kSpd = Math.round(speedKmh);
    const kRpm = Math.round(rpm / 80);
    const kBoost = Math.round(boostPct / 2);
    const key = `${kSpd}|${kRpm}|${gear}|${kBoost}`;
    if (key === lastGaugeKey) return;
    lastGaugeKey = key;

    const ctx = gaugeCtx;
    ctx.fillStyle = '#07090e';
    ctx.fillRect(0, 0, 512, 192);

    // Classic BMW backlit amber cluster bezel
    ctx.strokeStyle = 'rgba(255, 132, 32, 0.38)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 504, 184);

    const drawDial = (
      cx: number,
      cy: number,
      r: number,
      norm: number,
      isRedlineZone: boolean,
      label: string,
      maxTickLabel: string
    ) => {
      const startA = Math.PI * 0.75;
      const sweep = Math.PI * 1.5;

      // Subtle inner amber dial glow halo
      const halo = ctx.createRadialGradient(cx, cy, r * 0.25, cx, cy, r * 1.05);
      halo.addColorStop(0, 'rgba(255, 118, 20, 0.10)');
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.05, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 145, 50, 0.32)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, startA, startA + sweep);
      ctx.stroke();

      if (isRedlineZone) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(cx, cy, r, startA + sweep * 0.84, startA + sweep);
        ctx.stroke();
      }

      for (let i = 0; i <= 8; i++) {
        const a = startA + (i / 8) * sweep;
        const inner = i % 2 === 0 ? r - 15 : r - 9;
        ctx.strokeStyle = isRedlineZone && i >= 7 ? '#ff4444' : '#ffa24a';
        ctx.lineWidth = i % 2 === 0 ? 3.5 : 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
        ctx.stroke();
      }

      // Glowing orange BMW needle
      const nA = startA + Math.max(0, Math.min(1, norm)) * sweep;
      ctx.save();
      ctx.shadowColor = '#ff5a14';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = '#ff6a18';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(nA) * 10, cy - Math.sin(nA) * 10);
      ctx.lineTo(cx + Math.cos(nA) * (r - 9), cy + Math.sin(nA) * (r - 9));
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#1b2029';
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ff7b24';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 168, 86, 0.9)';
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, cy + 38);

      ctx.fillStyle = 'rgba(255, 148, 60, 0.52)';
      ctx.font = '11px monospace';
      ctx.fillText(maxTickLabel, cx + r * 0.44, cy + r * 0.62);
    };

    // Left dial: Speedometer (0..280 km/h)
    drawDial(108, 102, 70, speedKmh / 280, false, 'KM/H', '280');
    // Right dial: Tachometer (0..8000 RPM)
    drawDial(404, 102, 70, rpm / 8000, true, 'RPM', '8k');

    // Center mini Fuel / Boost dial with glowing orange needle
    const fx = 256;
    const fy = 152;
    const fr = 28;
    const fStart = Math.PI * 1.1;
    const fSweep = Math.PI * 0.8;
    ctx.strokeStyle = 'rgba(255, 145, 50, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(fx, fy, fr, fStart, fStart + fSweep);
    ctx.stroke();
    const boostNorm = Math.max(0, Math.min(1, boostPct / 100));
    const fAngle = fStart + boostNorm * fSweep;
    ctx.save();
    ctx.shadowColor = '#ff5a14';
    ctx.shadowBlur = 7;
    ctx.strokeStyle = '#ff701c';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(fAngle) * (fr - 2), fy + Math.sin(fAngle) * (fr - 2));
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#ffa856';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FUEL/BST', fx, fy + 18);

    // Center digital speed & crisp gear readout
    ctx.fillStyle = '#ff9838';
    ctx.font = 'bold 46px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(kSpd), 256, 76);

    ctx.fillStyle = gear === 'R' ? '#f87171' : '#38bdf8';
    ctx.font = 'bold 28px monospace';
    ctx.fillText(gear, 256, 112);

    // Subtle M-style RPM shift LEDs along top center
    const rpmNorm = Math.min(1, rpm / 7500);
    for (let i = 0; i < 6; i++) {
      const lit = rpmNorm > 0.62 + i * 0.062;
      ctx.fillStyle = lit ? (i >= 4 ? '#ef4444' : i >= 2 ? '#f59e0b' : '#22c55e') : '#1c212c';
      ctx.fillRect(204 + i * 18, 16, 12, 8);
    }

    gaugeTex.needsUpdate = true;
  };
  updateCockpit(0, 0, 880, 'N', 100);

  const defaultPaintColor = paintMat.color.getHex();
  const setPaintOverride = (colorHex: number | null): void => {
    paintMat.color.setHex(colorHex ?? defaultPaintColor);
  };

  const setHeadlightsOn = (on: boolean): void => {
    headlightMat.emissiveIntensity = on ? 3.4 : 0.25;
    fogLightMat.emissiveIntensity = on ? 2.0 : 0.15;
    poolMat.opacity = on ? 0.44 : 0.0;
    for (const p of headlightPools) {
      p.visible = on;
    }
  };

  const setCockpitVisible = (active: boolean): void => {
    cockpitGroup.visible = active;
    hull.visible = !active;
    cabin.visible = !active;
    interiorBox.visible = !active;
    for (const ch of bodyGroup.children) {
      // Keep headrests hidden inside cockpit camera so camera never clips them
      if (ch.position.y > 1.08 && ch.position.y < 1.2 && Math.abs(ch.position.z - 0.12) < 0.05) {
        ch.visible = !active;
      }
    }
  };

  const setReflectionQuality = (clearcoatStrength: number, envMapIntensityMul: number): void => {
    paintMat.clearcoat = clearcoatStrength;
    paintMat.clearcoatRoughness = clearcoatStrength >= 0.95 ? 0.07 : 0.14;
    paintMat.envMapIntensity = 1.45 * envMapIntensityMul;
    glassMat.clearcoat = clearcoatStrength;
    glassMat.clearcoatRoughness = clearcoatStrength >= 0.95 ? 0.02 : 0.06;
    glassMat.envMapIntensity = 1.9 * envMapIntensityMul;
    chromeMat.envMapIntensity = 1.5 * envMapIntensityMul;
    rimLipMat.envMapIntensity = 1.25 * envMapIntensityMul;
    paintMat.needsUpdate = true;
    glassMat.needsUpdate = true;
  };

  return {
    root,
    bodyGroup,
    wheels,
    frontPivots,
    brakeLightMat,
    brakeGlowMat,
    brakeRoadWashMat,
    exhaustFlames,
    headlightPools,
    setHeadlightsOn,
    setCockpitVisible,
    setReflectionQuality,
    setMirrorSkyColors,
    setPaintOverride,
    updateCockpit,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
