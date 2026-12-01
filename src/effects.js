import * as THREE from 'three';
import { CONFIG, SETTINGS } from './config.js';

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();

/**
 * Object-pooled instanced visual effects:
 * - Cartoon explosions & feathers
 * - Wingtip motion trails
 * - Peripheral 3D speed lines
 * - Sonic boom shockwave cone & ring
 */
export class EffectsManager {
  constructor(scene) {
    this.scene = scene;

    // 1. Particle Pool (explosions + feathers)
    const pCount = CONFIG.effects.particlePoolSize;
    const pGeo = new THREE.IcosahedronGeometry(0.65, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, pCount);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.particleMesh);

    this.particles = [];
    for (let i = 0; i < pCount; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        life: 0,
        maxLife: 1,
        scale: 1,
        isFeather: false,
        color: new THREE.Color(0xffffff),
      });
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _color);
    }
    this.particleCursor = 0;

    // 2. Wingtip Trail Pool (Instanced stretched streaks)
    const tCount = CONFIG.effects.trailPoolSize;
    const tGeo = new THREE.BoxGeometry(0.22, 0.22, 1.0);
    const tMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
    });
    this.trailMesh = new THREE.InstancedMesh(tGeo, tMat, tCount);
    this.trailMesh.frustumCulled = false;
    this.trailMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.trailMesh);

    this.trails = [];
    for (let i = 0; i < tCount; i++) {
      this.trails.push({
        active: false,
        pos: new THREE.Vector3(),
        quat: new THREE.Quaternion(),
        life: 0,
        maxLife: 0.45,
        width: 0.3,
        length: 6,
      });
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.trailMesh.setMatrixAt(i, _dummy.matrix);
      this.trailMesh.setColorAt(i, _color);
    }
    this.trailCursor = 0;

    // 3. 3D Speed Lines Pool
    const sCount = CONFIG.effects.speedLinePoolSize;
    const sGeo = new THREE.BoxGeometry(0.08, 0.08, 1.0);
    const sMat = new THREE.MeshBasicMaterial({
      color: 0xe6fbff,
      transparent: true,
      opacity: 0.55,
    });
    this.speedLineMesh = new THREE.InstancedMesh(sGeo, sMat, sCount);
    this.speedLineMesh.frustumCulled = false;
    this.speedLineMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.speedLineMesh);

    this.speedLines = [];
    for (let i = 0; i < sCount; i++) {
      this.speedLines.push({
        active: false,
        pos: new THREE.Vector3(),
        length: 12,
        life: 0,
        maxLife: 0.4,
      });
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.speedLineMesh.setMatrixAt(i, _dummy.matrix);
    }

    // 4. Sonic Boom Shockwave (Expanding Mach Ring + Cone)
    this.shockwaveGroup = new THREE.Group();
    this.shockwaveRing = new THREE.Mesh(
      new THREE.TorusGeometry(4.5, 0.45, 8, 28),
      new THREE.MeshBasicMaterial({
        color: 0xa8f5ff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    this.shockwaveCone = new THREE.Mesh(
      new THREE.ConeGeometry(7.5, 14, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38e8ff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.shockwaveCone.rotation.x = Math.PI * 0.5;
    this.shockwaveCone.position.z = 5;
    this.shockwaveGroup.add(this.shockwaveRing);
    this.shockwaveGroup.add(this.shockwaveCone);
    this.shockwaveGroup.visible = false;
    scene.add(this.shockwaveGroup);
    this.shockwaveTimer = 0;
    this.shockwaveDuration = 0.65;
  }

  spawnExplosion(position, baseColorHex = 0xff7b1c) {
    // Bright cartoon fireball burst + scattered comic feathers
    const burstCount = 26;
    for (let i = 0; i < burstCount; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;

      const isFeather = i >= 14;
      p.active = true;
      p.isFeather = isFeather;
      p.pos.copy(position);
      _v1.set(
        Math.random() - 0.5,
        Math.random() - 0.35,
        Math.random() - 0.5
      ).normalize();
      const speed = isFeather ? 18 + Math.random() * 34 : 26 + Math.random() * 58;
      p.vel.copy(_v1).multiplyScalar(speed);
      p.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.life = 0;
      p.maxLife = isFeather ? 0.95 + Math.random() * 0.55 : 0.42 + Math.random() * 0.28;
      p.scale = isFeather ? 1.15 : 2.1 + Math.random() * 2.4;

      if (isFeather) {
        p.color.setHex(i % 2 === 0 ? 0xffffff : 0x3b4254);
      } else {
        const palette = [baseColorHex, 0xffd43b, 0xff3b5c, 0xffffff];
        p.color.setHex(palette[i % palette.length]);
      }
    }
  }

  spawnHitSpark(position, colorHex = 0x38e8ff) {
    for (let i = 0; i < 8; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
      p.active = true;
      p.isFeather = false;
      p.pos.copy(position);
      p.vel.set(
        (Math.random() - 0.5) * 40,
        (Math.random() - 0.5) * 40,
        (Math.random() - 0.5) * 40
      );
      p.life = 0;
      p.maxLife = 0.28 + Math.random() * 0.14;
      p.scale = 1.0 + Math.random() * 1.1;
      p.color.setHex(colorHex);
    }
  }

  spawnWingTrail(position, quat, length, modeName) {
    const t = this.trails[this.trailCursor];
    this.trailCursor = (this.trailCursor + 1) % this.trails.length;

    t.active = true;
    t.pos.copy(position);
    t.quat.copy(quat);
    t.life = 0;
    t.maxLife = modeName === 'SUPERSONIC' ? 0.52 : modeName === 'TURBO' ? 0.36 : 0.22;
    t.width = modeName === 'SUPERSONIC' ? 0.85 : modeName === 'TURBO' ? 0.45 : 0.22;
    t.length = Math.max(2.5, length);

    if (modeName === 'SUPERSONIC') {
      _color.setHex(0x38e8ff);
    } else if (modeName === 'TURBO') {
      _color.setHex(0xffd43b);
    } else {
      _color.setHex(0xffffff);
    }
    this.trailMesh.setColorAt(
      (this.trailCursor + this.trails.length - 1) % this.trails.length,
      _color
    );
  }

  triggerSonicBoom(position, quat) {
    this.shockwaveGroup.position.copy(position);
    this.shockwaveGroup.quaternion.copy(quat);
    this.shockwaveGroup.scale.setScalar(0.6);
    this.shockwaveGroup.visible = true;
    this.shockwaveTimer = 0.001;
  }

  update(dt, playerPos, playerQuat, speed, modeName) {
    // Update particles
    let pDirty = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      pDirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      const t = p.life / p.maxLife;
      p.pos.addScaledVector(p.vel, dt);
      if (p.isFeather) {
        p.vel.multiplyScalar(Math.max(0, 1 - dt * 2.2));
        p.vel.y -= 9.8 * dt;
        p.rot.x += dt * 7;
        p.rot.y += dt * 5;
        _dummy.scale.set(p.scale * 1.4, p.scale * 0.2, p.scale * 0.65);
      } else {
        const s = p.scale * (1 - t * 0.85);
        _dummy.scale.setScalar(Math.max(0.01, s));
      }

      _dummy.position.copy(p.pos);
      _dummy.rotation.copy(p.rot);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (pDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    // Update wing trails
    let tDirty = false;
    for (let i = 0; i < this.trails.length; i++) {
      const tr = this.trails[i];
      if (!tr.active) continue;
      tDirty = true;
      tr.life += dt;
      if (tr.life >= tr.maxLife) {
        tr.active = false;
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.trailMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const fade = 1 - tr.life / tr.maxLife;
      _dummy.position.copy(tr.pos);
      _dummy.quaternion.copy(tr.quat);
      _dummy.scale.set(tr.width * fade, tr.width * fade, tr.length);
      _dummy.updateMatrix();
      this.trailMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (tDirty) {
      this.trailMesh.instanceMatrix.needsUpdate = true;
      if (this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate = true;
    }

    // Update 3D peripheral speed lines
    this._updateSpeedLines(dt, playerPos, playerQuat, speed, modeName);

    // Update Sonic Boom Shockwave
    if (this.shockwaveTimer > 0) {
      this.shockwaveTimer += dt;
      const u = this.shockwaveTimer / this.shockwaveDuration;
      if (u >= 1) {
        this.shockwaveTimer = 0;
        this.shockwaveGroup.visible = false;
      } else {
        const scale = 0.7 + u * 8.5;
        this.shockwaveGroup.scale.setScalar(scale);
        const alpha = (1 - u) * 0.75;
        this.shockwaveRing.material.opacity = alpha;
        this.shockwaveCone.material.opacity = alpha * 0.42;
      }
    }
  }

  _updateSpeedLines(dt, playerPos, playerQuat, speed, modeName) {
    const activeTarget =
      modeName === 'SUPERSONIC' ? this.speedLines.length : modeName === 'TURBO' ? 45 : 14;

    _forward.set(0, 0, -1).applyQuaternion(playerQuat);
    _right.set(1, 0, 0).applyQuaternion(playerQuat);
    _up.set(0, 1, 0).applyQuaternion(playerQuat);

    const minRing = SETTINGS.comfortMode ? 14 : 6;
    const maxRing = SETTINGS.comfortMode ? 36 : 26;

    for (let i = 0; i < this.speedLines.length; i++) {
      const s = this.speedLines[i];
      const shouldBeActive = i < activeTarget;

      if (!s.active && shouldBeActive) {
        this._respawnSpeedLine(s, playerPos, minRing, maxRing);
      }

      if (!s.active) {
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.speedLineMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      s.life += dt;
      // Move line backward relative to player motion by letting world position lag & respawn ahead
      s.pos.addScaledVector(_forward, -speed * 0.35 * dt);

      if (s.life >= s.maxLife || s.pos.distanceToSquared(playerPos) > 150 * 150) {
        if (shouldBeActive) {
          this._respawnSpeedLine(s, playerPos, minRing, maxRing);
        } else {
          s.active = false;
          _dummy.scale.setScalar(0);
          _dummy.updateMatrix();
          this.speedLineMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
      }

      const len = modeName === 'SUPERSONIC' ? 22 : modeName === 'TURBO' ? 12 : 5;
      _dummy.position.copy(s.pos);
      _dummy.quaternion.copy(playerQuat);
      _dummy.scale.set(1.2, 1.2, len);
      _dummy.updateMatrix();
      this.speedLineMesh.setMatrixAt(i, _dummy.matrix);
    }

    this.speedLineMesh.instanceMatrix.needsUpdate = true;
  }

  _respawnSpeedLine(s, playerPos, minRing, maxRing) {
    s.active = true;
    s.life = 0;
    s.maxLife = 0.25 + Math.random() * 0.3;

    const angle = Math.random() * Math.PI * 2;
    const radius = minRing + Math.random() * (maxRing - minRing);
    const ahead = 45 + Math.random() * 80;

    _v1
      .copy(playerPos)
      .addScaledVector(_forward, ahead)
      .addScaledVector(_right, Math.cos(angle) * radius)
      .addScaledVector(_up, Math.sin(angle) * radius);
    s.pos.copy(_v1);
  }
}
