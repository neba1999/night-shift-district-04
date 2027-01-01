import * as THREE from 'three';

export interface PlayerCharacterRig {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  updatePose: (walkPhase: number, speedRatio: number, isGrounded: boolean) => void;
  dispose: () => void;
}

/**
 * Builds a smooth, proportioned low-poly driver character for third-person on-foot exploration
 * (rounded head & hair, sunglasses, tailored Estoril Blue jacket with amber stripe, slim jeans,
 * sneakers, and smooth arm/leg swing + idle breathing). Uses lightweight MeshLambertMaterial.
 */
export function buildPlayerCharacter(): PlayerCharacterRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const jacketMat = track(new THREE.MeshLambertMaterial({ color: 0x1d4ed8 }));
  const jacketDarkMat = track(new THREE.MeshLambertMaterial({ color: 0x173a9e }));
  const stripeMat = track(new THREE.MeshLambertMaterial({ color: 0xf59e0b }));
  const pantsMat = track(new THREE.MeshLambertMaterial({ color: 0x1f2937 }));
  const shoeMat = track(new THREE.MeshLambertMaterial({ color: 0xeef2f7 }));
  const soleMat = track(new THREE.MeshLambertMaterial({ color: 0x334155 }));
  const skinMat = track(new THREE.MeshLambertMaterial({ color: 0xe8bc94 }));
  const hairMat = track(new THREE.MeshLambertMaterial({ color: 0x241c17 }));
  const glassMat = track(new THREE.MeshLambertMaterial({ color: 0x0f172a }));

  // Soft grounded contact shadow blob
  const shadow = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.46, 12)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      })
    )
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);

  // Pelvis / hip band joining torso and legs cleanly
  const hips = new THREE.Mesh(track(new THREE.CylinderGeometry(0.19, 0.18, 0.16, 8)), pantsMat);
  hips.position.y = 0.88;
  body.add(hips);

  // Contoured tapered athletic torso jacket (wider shoulders, slim waist)
  const torso = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.18, 0.56, 8)), jacketMat);
  torso.scale.set(1.06, 1.0, 0.68);
  torso.position.y = 1.2;
  torso.castShadow = true;
  body.add(torso);

  // Subtle jacket collar & shoulder yoke
  const collar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.16, 0.09, 8)), jacketDarkMat);
  collar.position.y = 1.5;
  body.add(collar);

  // Classic amber M-inspired vertical racing stripe along left chest/back
  const stripeGeo = track(new THREE.BoxGeometry(0.065, 0.54, 0.315));
  const stripe = new THREE.Mesh(stripeGeo, stripeMat);
  stripe.position.set(-0.11, 1.2, 0);
  body.add(stripe);

  // Rounded neck + stylized spherical head
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.065, 0.075, 0.12, 7)), skinMat);
  neck.position.y = 1.56;
  body.add(neck);

  const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.175, 10, 8)), skinMat);
  head.scale.set(0.92, 1.06, 0.96);
  head.position.y = 1.72;
  head.castShadow = true;
  body.add(head);

  // Swept rounded hair cap
  const hairTop = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.185, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.56)),
    hairMat
  );
  hairTop.scale.set(0.94, 1.02, 1.0);
  hairTop.position.set(0, 1.755, 0.015);
  hairTop.rotation.x = 0.2;
  body.add(hairTop);

  // Sleek Miami coastal sunglasses facing forward (-Z)
  const shades = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.055, 0.06)), glassMat);
  shades.position.set(0, 1.73, -0.15);
  body.add(shades);

  // Smooth rounded tapered legs + sneakers
  const upperLegGeo = track(new THREE.CylinderGeometry(0.095, 0.076, 0.72, 7));
  const shoeUpperGeo = track(new THREE.CapsuleGeometry(0.068, 0.11, 3, 6));
  const shoeSoleGeo = track(new THREE.BoxGeometry(0.145, 0.045, 0.24));

  const makeLeg = (sx: number) => {
    const g = new THREE.Group();
    g.position.set(sx, 0.85, 0);
    const leg = new THREE.Mesh(upperLegGeo, pantsMat);
    leg.position.y = -0.36;
    leg.castShadow = true;
    g.add(leg);

    const shoe = new THREE.Mesh(shoeUpperGeo, shoeMat);
    shoe.rotation.x = Math.PI / 2;
    shoe.position.set(0, -0.74, -0.05);
    g.add(shoe);

    const sole = new THREE.Mesh(shoeSoleGeo, soleMat);
    sole.position.set(0, -0.79, -0.045);
    g.add(sole);

    body.add(g);
    return g;
  };
  const leftLeg = makeLeg(-0.115);
  const rightLeg = makeLeg(0.115);

  // Smooth shoulder cap + tapered sleeves + rounded hands
  const shoulderGeo = track(new THREE.SphereGeometry(0.075, 7, 6));
  const armGeo = track(new THREE.CylinderGeometry(0.07, 0.056, 0.56, 7));
  const handGeo = track(new THREE.SphereGeometry(0.054, 6, 5));

  const makeArm = (sx: number) => {
    const g = new THREE.Group();
    g.position.set(sx, 1.43, 0);
    const sh = new THREE.Mesh(shoulderGeo, jacketMat);
    g.add(sh);
    const arm = new THREE.Mesh(armGeo, jacketMat);
    arm.position.y = -0.28;
    arm.castShadow = true;
    g.add(arm);
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.y = -0.58;
    g.add(hand);
    body.add(g);
    return g;
  };
  const leftArm = makeArm(-0.245);
  const rightArm = makeArm(0.245);

  const updatePose = (walkPhase: number, speedRatio: number, isGrounded: boolean) => {
    const swing = isGrounded ? Math.sin(walkPhase) * 0.62 * speedRatio : 0.34;
    const armSway = isGrounded && speedRatio < 0.05 ? Math.sin(performance.now() * 0.0022) * 0.03 : 0;
    leftLeg.rotation.x = swing;
    rightLeg.rotation.x = -swing;
    leftArm.rotation.x = -swing * 0.78 + armSway;
    rightArm.rotation.x = swing * 0.78 - armSway;
    // Slight natural outward shoulder angle
    leftArm.rotation.z = 0.08;
    rightArm.rotation.z = -0.08;
    // Smooth torso forward lean & vertical bounce when jogging/sprinting
    body.rotation.x = isGrounded ? 0.06 * speedRatio : -0.05;
    body.position.y = isGrounded
      ? Math.abs(Math.sin(walkPhase)) * 0.042 * speedRatio
      : 0;
  };

  return {
    root,
    body,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    updatePose,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
