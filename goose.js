import * as THREE from 'three';

// Shared low-poly geometries for crisp Quest 3 performance
const GEOM = {
  body: new THREE.IcosahedronGeometry(1, 1),
  tail: new THREE.ConeGeometry(0.55, 1.4, 5),
  neck: new THREE.CylinderGeometry(0.28, 0.42, 1.7, 7),
  head: new THREE.IcosahedronGeometry(0.46, 1),
  beak: new THREE.ConeGeometry(0.24, 0.82, 5),
  eye: new THREE.SphereGeometry(0.11, 6, 6),
  wingInner: new THREE.BoxGeometry(1.75, 0.14, 1.05),
  wingOuter: new THREE.ConeGeometry(0.46, 1.85, 4),
  leg: new THREE.CylinderGeometry(0.08, 0.08, 0.75, 5),
  foot: new THREE.ConeGeometry(0.28, 0.42, 3),
};

const MATS = {
  whiteFeather: new THREE.MeshLambertMaterial({ color: 0xffffff }),
  whiteWingTip: new THREE.MeshLambertMaterial({ color: 0xe6f2ff }),
  enemyFeather: new THREE.MeshLambertMaterial({ color: 0x3b4254 }),
  enemyWingTip: new THREE.MeshLambertMaterial({ color: 0x242936 }),
  orange: new THREE.MeshLambertMaterial({ color: 0xff7b1c }),
  playerEye: new THREE.MeshBasicMaterial({ color: 0x111118 }),
  playerEyeGlow: new THREE.MeshBasicMaterial({ color: 0x38e8ff }),
  enemyEyeGlow: new THREE.MeshBasicMaterial({ color: 0xff2a4b }),
  bandanaRed: new THREE.MeshLambertMaterial({ color: 0xff3b5c }),
};

/**
 * Creates a recognizable low-poly 3D goose facing -Z.
 * @param {object} options
 * @param {boolean} [options.isEnemy=false]
 * @param {number} [options.scale=1]
 */
export function createGooseMesh({ isEnemy = false, scale = 1 } = {}) {
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const featherMat = isEnemy ? MATS.enemyFeather : MATS.whiteFeather;
  const tipMat = isEnemy ? MATS.enemyWingTip : MATS.whiteWingTip;

  // Main aerodynamic torso
  const body = new THREE.Mesh(GEOM.body, featherMat);
  body.scale.set(0.95, 0.82, 1.72);
  root.add(body);

  // Tail feathers pointing +Z
  const tail = new THREE.Mesh(GEOM.tail, tipMat);
  tail.rotation.x = Math.PI * 0.56;
  tail.position.set(0, 0.18, 1.75);
  root.add(tail);

  // Neck + Head group (for expressive bobbing/honk animation)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.25, -1.25);
  root.add(headPivot);

  const neck = new THREE.Mesh(GEOM.neck, featherMat);
  neck.rotation.x = -Math.PI * 0.34;
  neck.position.set(0, 0.38, -0.58);
  headPivot.add(neck);

  const head = new THREE.Mesh(GEOM.head, featherMat);
  head.position.set(0, 0.82, -1.22);
  headPivot.add(head);

  // Orange beak pointing -Z
  const beak = new THREE.Mesh(GEOM.beak, MATS.orange);
  beak.rotation.x = -Math.PI * 0.5;
  beak.scale.set(1.05, 1.0, 0.72);
  beak.position.set(0, 0.77, -1.78);
  headPivot.add(beak);

  // Optional funny red headband on enemy geese so they read as "bandits"
  if (isEnemy) {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.14, 8),
      MATS.bandanaRed
    );
    band.position.set(0, 0.92, -1.22);
    headPivot.add(band);
  }

  // Eyes + laser muzzle anchors
  const eyeMat = isEnemy ? MATS.enemyEyeGlow : MATS.playerEye;
  const leftEye = new THREE.Mesh(GEOM.eye, eyeMat);
  leftEye.position.set(-0.31, 0.92, -1.46);
  headPivot.add(leftEye);

  const rightEye = new THREE.Mesh(GEOM.eye, eyeMat);
  rightEye.position.set(0.31, 0.92, -1.46);
  headPivot.add(rightEye);

  const leftEyeMuzzle = new THREE.Object3D();
  leftEyeMuzzle.position.set(-0.32, 0.92, -1.6);
  headPivot.add(leftEyeMuzzle);

  const rightEyeMuzzle = new THREE.Object3D();
  rightEyeMuzzle.position.set(0.32, 0.92, -1.6);
  headPivot.add(rightEyeMuzzle);

  // Articulated Wings
  const leftWingPivot = new THREE.Group();
  leftWingPivot.position.set(-0.78, 0.25, -0.15);
  root.add(leftWingPivot);

  const lInner = new THREE.Mesh(GEOM.wingInner, featherMat);
  lInner.position.set(-0.9, 0, 0);
  leftWingPivot.add(lInner);

  const lOuter = new THREE.Mesh(GEOM.wingOuter, tipMat);
  lOuter.rotation.z = Math.PI * 0.5;
  lOuter.rotation.y = 0.22;
  lOuter.scale.set(0.38, 1.0, 1.15);
  lOuter.position.set(-2.45, 0, 0.25);
  leftWingPivot.add(lOuter);

  const leftWingTip = new THREE.Object3D();
  leftWingTip.position.set(-3.25, 0, 0.35);
  leftWingPivot.add(leftWingTip);

  const rightWingPivot = new THREE.Group();
  rightWingPivot.position.set(0.78, 0.25, -0.15);
  root.add(rightWingPivot);

  const rInner = new THREE.Mesh(GEOM.wingInner, featherMat);
  rInner.position.set(0.9, 0, 0);
  rightWingPivot.add(rInner);

  const rOuter = new THREE.Mesh(GEOM.wingOuter, tipMat);
  rOuter.rotation.z = -Math.PI * 0.5;
  rOuter.rotation.y = -0.22;
  rOuter.scale.set(0.38, 1.0, 1.15);
  rOuter.position.set(2.45, 0, 0.25);
  rightWingPivot.add(rOuter);

  const rightWingTip = new THREE.Object3D();
  rightWingTip.position.set(3.25, 0, 0.35);
  rightWingPivot.add(rightWingTip);

  // Orange webbed feet trailing behind
  const feetGroup = new THREE.Group();
  feetGroup.position.set(0, -0.42, 0.85);
  root.add(feetGroup);

  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(GEOM.leg, MATS.orange);
    leg.rotation.x = Math.PI * 0.44;
    leg.position.set(side * 0.32, -0.12, 0.35);
    feetGroup.add(leg);

    const foot = new THREE.Mesh(GEOM.foot, MATS.orange);
    foot.rotation.x = Math.PI * 0.5;
    foot.scale.set(1.1, 1.0, 0.28);
    foot.position.set(side * 0.34, -0.26, 0.82);
    feetGroup.add(foot);
  }

  return {
    root,
    body,
    headPivot,
    leftEye,
    rightEye,
    leftEyeMuzzle,
    rightEyeMuzzle,
    leftWingPivot,
    rightWingPivot,
    leftWingTip,
    rightWingTip,
    feetGroup,
    flapPhase: Math.random() * Math.PI * 2,
    honkTimer: 0,
    isEnemy,
  };
}

/**
 * Animates wing flapping, supersonic tucking, head honk bounce, and laser-eye glow.
 */
export function updateGooseAnimation(goose, dt, {
  flapRate = 8.0,
  flapAmp = 0.55,
  supersonic = false,
  shooting = false,
  honkPulse = 0,
} = {}) {
  goose.flapPhase += dt * flapRate;

  // At supersonic speeds, wings sweep into a sleek delta glide with micro-flutter
  const targetSweep = supersonic ? 0.42 : 0.0;
  const effectiveAmp = supersonic ? 0.14 : flapAmp;
  const flapAngle = Math.sin(goose.flapPhase) * effectiveAmp;

  goose.leftWingPivot.rotation.z = flapAngle;
  goose.rightWingPivot.rotation.z = -flapAngle;
  goose.leftWingPivot.rotation.y = THREE.MathUtils.lerp(
    goose.leftWingPivot.rotation.y,
    targetSweep,
    Math.min(1, dt * 10)
  );
  goose.rightWingPivot.rotation.y = THREE.MathUtils.lerp(
    goose.rightWingPivot.rotation.y,
    -targetSweep,
    Math.min(1, dt * 10)
  );

  // Feet tuck tightly at high speeds
  goose.feetGroup.rotation.x = THREE.MathUtils.lerp(
    goose.feetGroup.rotation.x,
    supersonic ? 0.22 : -0.15 + Math.sin(goose.flapPhase * 0.5) * 0.08,
    Math.min(1, dt * 8)
  );

  // Expressive head bob / honk tilt
  goose.headPivot.rotation.x =
    Math.sin(goose.flapPhase) * 0.04 - honkPulse * 0.28;

  // Eye glow when player shoots
  if (!goose.isEnemy) {
    const mat = shooting ? MATS.playerEyeGlow : MATS.playerEye;
    if (goose.leftEye.material !== mat) {
      goose.leftEye.material = mat;
      goose.rightEye.material = mat;
    }
  }
}
