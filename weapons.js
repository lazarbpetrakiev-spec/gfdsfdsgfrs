import * as THREE from 'three';
import { CONFIG } from './config.js';

const _dummy = new THREE.Object3D();
const _seg = new THREE.Vector3();
const _toCenter = new THREE.Vector3();
const _closest = new THREE.Vector3();
const _up = new THREE.Vector3(0, 0, -1);

/**
 * Object-pooled laser weapon system for player eye/wing lasers & enemy bolts.
 */
export class WeaponSystem {
  constructor(scene, effects, audio) {
    this.scene = scene;
    this.effects = effects;
    this.audio = audio;

    this.cooldownTimer = 0;
    this.eyeToggle = 0;
    this.isFiring = false;

    // Player Laser Pool (bright red/cyan elongated beams)
    const pSize = CONFIG.weapons.poolSize;
    const laserGeo = new THREE.CylinderGeometry(0.32, 0.32, 16, 6);
    laserGeo.rotateX(Math.PI * 0.5);
    const laserMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.playerMesh = new THREE.InstancedMesh(laserGeo, laserMat, pSize);
    this.playerMesh.frustumCulled = false;
    this.playerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.playerMesh);

    this.playerProjectiles = [];
    const cCyan = new THREE.Color(0x38e8ff);
    const cRed = new THREE.Color(0xff3b5c);
    for (let i = 0; i < pSize; i++) {
      this.playerProjectiles.push({
        active: false,
        pos: new THREE.Vector3(),
        prevPos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        quat: new THREE.Quaternion(),
        life: 0,
        color: i % 2 === 0 ? cRed : cCyan,
      });
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.playerMesh.setMatrixAt(i, _dummy.matrix);
      this.playerMesh.setColorAt(i, i % 2 === 0 ? cRed : cCyan);
    }
    this.playerCursor = 0;

    // Enemy Bolt Pool
    const eSize = CONFIG.weapons.enemyBoltPoolSize;
    const eGeo = new THREE.SphereGeometry(0.95, 6, 6);
    const eMat = new THREE.MeshBasicMaterial({ color: 0xff9f1c });
    this.enemyMesh = new THREE.InstancedMesh(eGeo, eMat, eSize);
    this.enemyMesh.frustumCulled = false;
    this.enemyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.enemyMesh);

    this.enemyBolts = [];
    for (let i = 0; i < eSize; i++) {
      this.enemyBolts.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
      });
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.enemyMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.enemyCursor = 0;
  }

  reset() {
    for (const p of this.playerProjectiles) p.active = false;
    for (const b of this.enemyBolts) b.active = false;
    this.cooldownTimer = 0;
    this.isFiring = false;
  }

  tryFirePlayer(dt, wantsFire, leftOrigin, rightOrigin, forwardDir, baseSpeed) {
    this.cooldownTimer = Math.max(0, this.cooldownTimer - dt);
    this.isFiring = wantsFire;

    if (!wantsFire || this.cooldownTimer > 0) return false;

    this.cooldownTimer = CONFIG.weapons.cooldown;
    this.eyeToggle = 1 - this.eyeToggle;

    // Fire twin beams simultaneously from both goose eyes for extra arcade chaos
    const speed = baseSpeed + CONFIG.weapons.projectileSpeed;
    this._spawnPlayerBeam(leftOrigin, forwardDir, speed);
    this._spawnPlayerBeam(rightOrigin, forwardDir, speed);
    this.audio.playLaser();
    return true;
  }

  _spawnPlayerBeam(origin, dir, speed) {
    const p = this.playerProjectiles[this.playerCursor];
    this.playerCursor = (this.playerCursor + 1) % this.playerProjectiles.length;

    p.active = true;
    p.pos.copy(origin);
    p.prevPos.copy(origin);
    p.vel.copy(dir).normalize().multiplyScalar(speed);
    p.quat.setFromUnitVectors(_up, dir);
    p.life = CONFIG.weapons.projectileLifetime;
  }

  spawnEnemyBolt(origin, targetPos) {
    const b = this.enemyBolts[this.enemyCursor];
    this.enemyCursor = (this.enemyCursor + 1) % this.enemyBolts.length;

    b.active = true;
    b.pos.copy(origin);
    b.vel
      .copy(targetPos)
      .sub(origin)
      .normalize()
      .multiplyScalar(CONFIG.weapons.enemyBoltSpeed);
    b.life = CONFIG.weapons.enemyBoltLifetime;
  }

  update(dt, enemies, playerPos, onEnemyKilled, onPlayerHit) {
    const hitRadiusSq = CONFIG.weapons.hitRadius * CONFIG.weapons.hitRadius;

    // Update Player Lasers
    for (let i = 0; i < this.playerProjectiles.length; i++) {
      const p = this.playerProjectiles[i];
      if (!p.active) {
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.playerMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.playerMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      p.prevPos.copy(p.pos);
      p.pos.addScaledVector(p.vel, dt);

      // Swept segment vs enemy sphere check
      let hitEnemy = null;
      for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
        const enemy = enemies[eIdx];
        if (!enemy.alive) continue;
        if (segmentSphereIntersect(p.prevPos, p.pos, enemy.pos, hitRadiusSq)) {
          hitEnemy = enemy;
          break;
        }
      }

      if (hitEnemy) {
        p.active = false;
        this.effects.spawnHitSpark(p.pos, 0x38e8ff);
        onEnemyKilled(hitEnemy);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.playerMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      _dummy.position.copy(p.pos);
      _dummy.quaternion.copy(p.quat);
      _dummy.scale.set(1, 1, 1.35);
      _dummy.updateMatrix();
      this.playerMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.playerMesh.instanceMatrix.needsUpdate = true;

    // Update Enemy Bolts
    const playerHitRadiusSq = 5.2 * 5.2;
    for (let i = 0; i < this.enemyBolts.length; i++) {
      const b = this.enemyBolts[i];
      if (!b.active) {
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.enemyMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.enemyMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      b.pos.addScaledVector(b.vel, dt);
      if (b.pos.distanceToSquared(playerPos) < playerHitRadiusSq) {
        b.active = false;
        this.effects.spawnHitSpark(b.pos, 0xff3b5c);
        onPlayerHit();
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.enemyMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      _dummy.position.copy(b.pos);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(1 + Math.sin(b.life * 25) * 0.25);
      _dummy.updateMatrix();
      this.enemyMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.enemyMesh.instanceMatrix.needsUpdate = true;
  }

  getCooldownFraction() {
    return 1 - Math.min(1, this.cooldownTimer / CONFIG.weapons.cooldown);
  }
}

function segmentSphereIntersect(a, b, center, radiusSq) {
  _seg.copy(b).sub(a);
  const lenSq = _seg.lengthSq();
  if (lenSq < 1e-6) {
    return a.distanceToSquared(center) <= radiusSq;
  }
  _toCenter.copy(center).sub(a);
  const t = THREE.MathUtils.clamp(_toCenter.dot(_seg) / lenSq, 0, 1);
  _closest.copy(a).addScaledVector(_seg, t);
  return _closest.distanceToSquared(center) <= radiusSq;
}
