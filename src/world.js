import * as THREE from 'three';
import { CONFIG } from './config.js';

/**
 * Builds one enormous, bright, open low-poly 3D world optimized for Meta Quest 3.
 */
export function createWorld(scene) {
  // Bright blue sky background & matching horizon fog
  const horizonColor = new THREE.Color(0x9be2ff);
  const zenithColor = new THREE.Color(0x1f8cff);
  scene.background = horizonColor;
  scene.fog = new THREE.Fog(horizonColor, 1800, 9500);

  // Clean 2-light setup for vibrant cartoon shading at low GPU cost
  const hemiLight = new THREE.HemisphereLight(0xdff6ff, 0x3b8c3b, 1.15);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff8e6, 1.25);
  sunLight.position.set(1200, 2200, 900);
  scene.add(sunLight);

  // Subtle low-poly sky dome with vertical color gradient
  const skyGeo = new THREE.SphereGeometry(10500, 24, 14);
  const posAttr = skyGeo.attributes.position;
  const skyColors = new Float32Array(posAttr.count * 3);
  const tmpColor = new THREE.Color();
  for (let i = 0; i < posAttr.count; i++) {
    const y = posAttr.getY(i);
    const t = THREE.MathUtils.clamp(y / 9000, 0, 1);
    tmpColor.copy(horizonColor).lerp(zenithColor, Math.pow(t, 0.72));
    skyColors[i * 3] = tmpColor.r;
    skyColors[i * 3 + 1] = tmpColor.g;
    skyColors[i * 3 + 2] = tmpColor.b;
  }
  skyGeo.setAttribute('color', new THREE.BufferAttribute(skyColors, 3));
  const skyMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    fog: false,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // Large green ground plane with subtle crisp meadow/speed-reference tiling texture
  const groundTex = createGroundTexture();
  const groundGeo = new THREE.CircleGeometry(CONFIG.world.groundRadius, 64);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshLambertMaterial({
    map: groundTex,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.y = 0;
  scene.add(ground);

  // Simple low-poly mountains (InstancedMesh for minimal draw calls)
  const mtCount = CONFIG.world.mountainCount;
  const mtGeo = new THREE.ConeGeometry(1, 1, 6);
  mtGeo.translate(0, 0.5, 0);
  const mtMat = new THREE.MeshLambertMaterial({ color: 0x4b775a, flatShading: true });
  const mountains = new THREE.InstancedMesh(mtGeo, mtMat, mtCount);

  const capGeo = new THREE.ConeGeometry(0.36, 0.36, 6);
  capGeo.translate(0, 0.82, 0);
  const capMat = new THREE.MeshLambertMaterial({ color: 0xf4fbff, flatShading: true });
  const snowCaps = new THREE.InstancedMesh(capGeo, capMat, mtCount);

  const dummy = new THREE.Object3D();
  for (let i = 0; i < mtCount; i++) {
    const angle = (i / mtCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
    const isOuter = i % 3 !== 0;
    const dist = isOuter
      ? 3600 + Math.random() * 2600
      : 1600 + Math.random() * 1700;
    const radius = isOuter ? 420 + Math.random() * 440 : 240 + Math.random() * 260;
    const height = isOuter ? 520 + Math.random() * 680 : 280 + Math.random() * 360;

    dummy.position.set(Math.cos(angle) * dist, -4, Math.sin(angle) * dist);
    dummy.rotation.set(0, Math.random() * Math.PI, 0);
    dummy.scale.set(radius, height, radius);
    dummy.updateMatrix();
    mountains.setMatrixAt(i, dummy.matrix);
    snowCaps.setMatrixAt(i, dummy.matrix);
  }
  mountains.instanceMatrix.needsUpdate = true;
  snowCaps.instanceMatrix.needsUpdate = true;
  scene.add(mountains);
  scene.add(snowCaps);

  // Simple puffy low-poly clouds (single InstancedMesh of stretched icosahedra)
  const cloudCount = CONFIG.world.cloudCount;
  const puffsPerCloud = 3;
  const cloudGeo = new THREE.IcosahedronGeometry(1, 0);
  const cloudMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    flatShading: true,
    transparent: true,
    opacity: 0.94,
  });
  const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount * puffsPerCloud);
  const cloudData = [];

  for (let c = 0; c < cloudCount; c++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 350 + Math.random() * 4400;
    const cx = Math.cos(angle) * dist;
    const cy = 220 + Math.random() * 1150;
    const cz = Math.sin(angle) * dist;
    const scale = 55 + Math.random() * 95;
    const driftSpeed = 4 + Math.random() * 8;

    const offsets = [
      { ox: 0, oy: 0, oz: 0, sx: 1.5, sy: 0.72, sz: 1.0 },
      { ox: -0.95, oy: -0.1, oz: 0.25, sx: 1.05, sy: 0.58, sz: 0.85 },
      { ox: 0.95, oy: -0.08, oz: -0.2, sx: 1.1, sy: 0.6, sz: 0.88 },
    ];
    cloudData.push({ cx, cy, cz, scale, driftSpeed, offsets });
  }

  updateClouds(clouds, cloudData, 0);
  scene.add(clouds);

  // Bright Sun disc high in the sky
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(380, 20),
    new THREE.MeshBasicMaterial({ color: 0xfff3a8, fog: false })
  );
  sunDisc.position.set(3600, 5600, 2700);
  sunDisc.lookAt(0, 0, 0);
  scene.add(sunDisc);

  return {
    update(dt) {
      updateClouds(clouds, cloudData, dt);
    },
  };
}

const _cloudDummy = new THREE.Object3D();

function updateClouds(mesh, cloudData, dt) {
  let idx = 0;
  const wrapLimit = 5000;
  for (let i = 0; i < cloudData.length; i++) {
    const c = cloudData[i];
    c.cx += c.driftSpeed * dt;
    if (c.cx > wrapLimit) c.cx = -wrapLimit;

    for (let p = 0; p < c.offsets.length; p++) {
      const o = c.offsets[p];
      _cloudDummy.position.set(
        c.cx + o.ox * c.scale,
        c.cy + o.oy * c.scale,
        c.cz + o.oz * c.scale
      );
      _cloudDummy.rotation.set(0, i * 0.7, 0);
      _cloudDummy.scale.set(o.sx * c.scale, o.sy * c.scale, o.sz * c.scale);
      _cloudDummy.updateMatrix();
      mesh.setMatrixAt(idx++, _cloudDummy.matrix);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
}

function createGroundTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Vibrant stylized meadow green
  ctx.fillStyle = '#47b849';
  ctx.fillRect(0, 0, size, size);

  // Subtle checkerboard/patch contrast so flying low gives awesome speed perception
  ctx.fillStyle = '#3da640';
  const cell = 128;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      if (((x + y) / cell) % 2 === 0) {
        ctx.fillRect(x, y, cell, cell);
      }
    }
  }

  // Light subtle grid lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= size; i += cell) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(95, 95);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
