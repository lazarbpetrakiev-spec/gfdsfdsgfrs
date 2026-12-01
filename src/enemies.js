import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createGooseMesh, updateGooseAnimation } from './goose.js';

const _toPlayer = new THREE.Vector3();
const _desiredDir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _lookMat = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
const _bankQuat = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);

/**
 * Manages AI-controlled bandit enemy geese across the open sky.
 */
export class EnemyManager {
  constructor(scene, effects, audio, weapons) {
    this.scene = scene;
    this.effects = effects;
    this.audio = audio;
    this.weapons = weapons;

    this.enemies = [];
    for (let i = 0; i < CONFIG.enemies.maxActive; i++) {
      const meshObj = createGooseMesh({ isEnemy: true, scale: 2.35 });
      meshObj.root.visible = false;
      scene.add(meshObj.root);

      this.enemies.push({
        id: i,
        meshObj,
        alive: false,
        respawnTimer: 0,
        pos: new THREE.Vector3(),
        quat: new THREE.Quaternion(),
        velDir: new THREE.Vector3(0, 0, -1),
        speed: 55,
        state: 'PATROL',
        stateTimer: 0,
        attackCooldown: 2 + Math.random() * 4,
        waypoint: new THREE.Vector3(),
        evadeSeed: Math.random() * Math.PI * 2,
      });
    }
  }

  reset(playerPos) {
    for (let i = 0; i < this.enemies.length; i++) {
      this._spawnEnemy(this.enemies[i], playerPos, i < 10);
    }
  }

  _spawnEnemy(enemy, playerPos, nearPlayer = false) {
    const minD = nearPlayer ? 180 : CONFIG.enemies.spawnMinDist;
    const maxD = nearPlayer ? 820 : CONFIG.enemies.spawnMaxDist;
    const angle = Math.random() * Math.PI * 2;
    const dist = minD + Math.random() * (maxD - minD);

    enemy.pos.set(
      THREE.MathUtils.clamp(
        playerPos.x + Math.cos(angle) * dist,
        -CONFIG.world.playRadius * 0.85,
        CONFIG.world.playRadius * 0.85
      ),
      THREE.MathUtils.clamp(
        90 + Math.random() * 520,
        CONFIG.world.minAltitude + 35,
        CONFIG.world.maxAltitude - 180
      ),
      THREE.MathUtils.clamp(
        playerPos.z + Math.sin(angle) * dist,
        -CONFIG.world.playRadius * 0.85,
        CONFIG.world.playRadius * 0.85
      )
    );

    enemy.velDir
      .set(Math.random() - 0.5, (Math.random() - 0.5) * 0.2, Math.random() - 0.5)
      .normalize();
    enemy.speed = 52 + Math.random() * 42;
    enemy.state = Math.random() < 0.35 ? 'APPROACH' : 'PATROL';
    enemy.stateTimer = 2.5 + Math.random() * 4;
    enemy.attackCooldown = 2.2 + Math.random() * 4.5;
    this._pickWaypoint(enemy, playerPos);

    enemy.alive = true;
    enemy.respawnTimer = 0;
    enemy.meshObj.root.position.copy(enemy.pos);
    enemy.meshObj.root.visible = true;
  }

  _pickWaypoint(enemy, centerPos) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 250 + Math.random() * CONFIG.enemies.patrolRadius;
    enemy.waypoint.set(
      THREE.MathUtils.clamp(
        centerPos.x + Math.cos(angle) * dist,
        -CONFIG.world.playRadius * 0.85,
        CONFIG.world.playRadius * 0.85
      ),
      80 + Math.random() * 560,
      THREE.MathUtils.clamp(
        centerPos.z + Math.sin(angle) * dist,
        -CONFIG.world.playRadius * 0.85,
        CONFIG.world.playRadius * 0.85
      )
    );
  }

  killEnemy(enemy) {
    if (!enemy.alive) return;
    enemy.alive = false;
    enemy.respawnTimer = CONFIG.enemies.respawnDelay;
    enemy.meshObj.root.visible = false;
    this.effects.spawnExplosion(enemy.pos, 0xff7b1c);
    this.audio.playExplosion();
  }

  update(dt, playerPos, playerForward, isPlayerFiring) {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];

      if (!e.alive) {
        e.respawnTimer -= dt;
        if (e.respawnTimer <= 0) {
          this._spawnEnemy(e, playerPos, false);
        }
        continue;
      }

      e.stateTimer -= dt;
      e.attackCooldown -= dt;

      _toPlayer.copy(playerPos).sub(e.pos);
      const distSq = _toPlayer.lengthSq();
      const dist = Math.sqrt(distSq);

      // Keep enemies within reachable airspace around the player if they wander super far
      if (dist > CONFIG.enemies.spawnMaxDist * 1.45) {
        e.state = 'APPROACH';
        e.stateTimer = 4.0;
      }

      // Check if player is aiming near this enemy & firing -> EVADE!
      if (dist < 420 && isPlayerFiring) {
        _desiredDir.copy(e.pos).sub(playerPos).normalize();
        if (_desiredDir.dot(playerForward) > 0.92 && e.state !== 'EVADE') {
          e.state = 'EVADE';
          e.stateTimer = 1.6 + Math.random() * 0.8;
          e.evadeSeed = Math.random() * Math.PI * 2;
        }
      }

      if (e.stateTimer <= 0) {
        const roll = Math.random();
        if (dist > 950 || roll < 0.42) {
          e.state = 'APPROACH';
          e.stateTimer = 3.2 + Math.random() * 2.5;
        } else {
          e.state = 'PATROL';
          e.stateTimer = 4.0 + Math.random() * 4.0;
          this._pickWaypoint(e, playerPos);
        }
      }

      // Compute desired direction
      if (e.state === 'APPROACH') {
        _desiredDir.copy(_toPlayer).normalize();
        if (dist < 140) {
          e.state = 'PATROL';
          this._pickWaypoint(e, playerPos);
        }
      } else if (e.state === 'EVADE') {
        e.evadeSeed += dt * 5.2;
        _desiredDir
          .copy(e.velDir)
          .addScaledVector(_up, Math.sin(e.evadeSeed) * 0.8)
          .normalize();
        _desiredDir.x += Math.cos(e.evadeSeed * 1.3) * 0.9;
        _desiredDir.z += Math.sin(e.evadeSeed * 1.3) * 0.9;
        _desiredDir.normalize();
      } else {
        _desiredDir.copy(e.waypoint).sub(e.pos);
        if (_desiredDir.lengthSq() < 120 * 120) {
          this._pickWaypoint(e, playerPos);
          _desiredDir.copy(e.waypoint).sub(e.pos);
        }
        _desiredDir.normalize();
      }

      // Smooth turn toward desired direction
      const turnRate = e.state === 'EVADE' ? 3.2 : 1.35;
      e.velDir.lerp(_desiredDir, Math.min(1, dt * turnRate)).normalize();

      // Enforce safe altitude floor/ceiling
      if (e.pos.y < CONFIG.world.minAltitude + 35) {
        e.velDir.y = Math.max(e.velDir.y, 0.35);
        e.velDir.normalize();
      } else if (e.pos.y > CONFIG.world.maxAltitude - 250) {
        e.velDir.y = Math.min(e.velDir.y, -0.25);
        e.velDir.normalize();
      }

      const targetSpeed = e.state === 'EVADE' ? 108 : e.state === 'APPROACH' ? 84 : 62;
      e.speed = THREE.MathUtils.lerp(e.speed, targetSpeed, Math.min(1, dt * 2.5));
      e.pos.addScaledVector(e.velDir, e.speed * dt);

      // Orient goose along velocity with playful turn banking
      _forward.copy(e.pos).add(e.velDir);
      _lookMat.lookAt(e.pos, _forward, _up);
      _targetQuat.setFromRotationMatrix(_lookMat);

      const bankAngle = THREE.MathUtils.clamp(
        (_desiredDir.x * e.velDir.z - _desiredDir.z * e.velDir.x) * 1.4,
        -0.75,
        0.75
      );
      _bankQuat.setFromAxisAngle(_zAxis, bankAngle);
      _targetQuat.multiply(_bankQuat);
      e.quat.slerp(_targetQuat, Math.min(1, dt * 6));

      e.meshObj.root.position.copy(e.pos);
      e.meshObj.root.quaternion.copy(e.quat);

      updateGooseAnimation(e.meshObj, dt, {
        flapRate: e.state === 'EVADE' ? 14 : 8.5,
        flapAmp: 0.58,
      });

      // Occasional enemy attack when reasonably close & roughly facing player
      if (e.attackCooldown <= 0 && dist < 540 && dist > 85) {
        _toPlayer.normalize();
        if (_toPlayer.dot(e.velDir) > 0.5) {
          this.weapons.spawnEnemyBolt(e.pos, playerPos);
          e.attackCooldown = 4.2 + Math.random() * 4.5;
        } else {
          e.attackCooldown = 1.5;
        }
      }
    }
  }
}
