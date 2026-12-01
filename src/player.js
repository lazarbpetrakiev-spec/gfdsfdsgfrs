import * as THREE from 'three';
import { CONFIG, SETTINGS } from './config.js';
import { createGooseMesh, updateGooseAnimation } from './goose.js';

const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _qDelta = new THREE.Quaternion();
const _qPitch = new THREE.Quaternion();
const _qYaw = new THREE.Quaternion();
const _qRoll = new THREE.Quaternion();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _leftEyePos = new THREE.Vector3();
const _rightEyePos = new THREE.Vector3();
const _leftTipPos = new THREE.Vector3();
const _rightTipPos = new THREE.Vector3();
const _targetRigPos = new THREE.Vector3();
const _targetRigQuat = new THREE.Quaternion();
const _flatLookDir = new THREE.Vector3();
const _lookMat = new THREE.Matrix4();
const _worldUp = new THREE.Vector3(0, 1, 0);

/**
 * Player Goose flight physics, maneuvers, laser firing anchors, and VR/Desktop camera rig.
 */
export class PlayerController {
  constructor(scene, camera, xrRig, audio, effects, weapons) {
    this.scene = scene;
    this.camera = camera;
    this.xrRig = xrRig;
    this.audio = audio;
    this.effects = effects;
    this.weapons = weapons;

    // Root flight transform
    this.flightGroup = new THREE.Group();
    scene.add(this.flightGroup);

    // Visual goose child (handles cosmetic barrel rolls & banking in Comfort Mode)
    this.gooseVisual = new THREE.Group();
    this.flightGroup.add(this.gooseVisual);

    this.gooseMesh = createGooseMesh({ isEnemy: false, scale: 1.0 });
    this.gooseVisual.add(this.gooseMesh.root);

    this.pos = this.flightGroup.position;
    this.quat = this.flightGroup.quaternion;

    // Flight state
    this.baseThrust = 0.45;
    this.effectiveThrust = 0.45;
    this.speed = CONFIG.flight.modes.NORMAL.cruiseSpeed;
    this.sinkSpeed = 0;
    this.isStalling = false;
    this.modeName = 'NORMAL';
    this.prevModeName = 'NORMAL';

    // Maneuver timers
    this.barrelRollTimer = 0;
    this.barrelRollDir = 1;
    this.loopTimer = 0;
    this.honkPulse = 0;
    this.flapSoundCooldown = 0;
    this.trailTimer = 0;
    this.hitShakeTimer = 0;

    // Smoothed visual bank angle
    this.visualBank = 0;

    this.reset();
  }

  reset() {
    this.pos.set(0, CONFIG.world.spawnAltitude, 0);
    this.quat.identity();
    this.gooseVisual.rotation.set(0, 0, 0);

    this.baseThrust = 0.45;
    this.effectiveThrust = 0.45;
    this.speed = CONFIG.flight.modes.NORMAL.cruiseSpeed;
    this.sinkSpeed = 0;
    this.isStalling = false;
    this.modeName = 'NORMAL';
    this.prevModeName = 'NORMAL';
    this.barrelRollTimer = 0;
    this.loopTimer = 0;
    this.honkPulse = 0;
    this.visualBank = 0;
    this.hitShakeTimer = 0;

    this._syncRigImmediate();
  }

  _syncRigImmediate() {
    _forward.set(0, 0, -1).applyQuaternion(this.quat);
    _up.set(0, 1, 0).applyQuaternion(this.quat);
    this.xrRig.position
      .copy(this.pos)
      .addScaledVector(_forward, -8.2)
      .addScaledVector(_up, 2.3);
    this.xrRig.quaternion.copy(this.quat);
  }

  triggerHonk() {
    this.honkPulse = 1.0;
    this.audio.playHonk(0.96 + Math.random() * 0.1, 0.58);
  }

  triggerBarrelRoll(dir = 1) {
    if (this.barrelRollTimer > 0) return;
    this.barrelRollTimer = CONFIG.flight.barrelRollDuration;
    this.barrelRollDir = dir >= 0 ? 1 : -1;
    this.audio.playWhoosh();
  }

  triggerVerticalLoop() {
    if (this.loopTimer > 0) return;
    this.loopTimer = CONFIG.flight.verticalLoopDuration;
    this.audio.playWhoosh();
  }

  onHitByEnemy() {
    this.hitShakeTimer = 0.28;
    this.audio.playHonk(1.35, 0.45);
  }

  /**
   * @param {number} dt
   * @param {object} input Unified input snapshot from desktop + WebXR controllers
   * @param {boolean} isVR
   */
  update(dt, input, isVR) {
    const sens = SETTINGS.sensitivity;

    // 1. Throttle & Afterburner Spooling (0-100% throttle, slower 100% -> 110% supersonic ramp)
    if (input.throttleDelta !== 0) {
      this.baseThrust = THREE.MathUtils.clamp(
        this.baseThrust + input.throttleDelta * 0.55 * dt,
        0,
        1.0
      );
    }

    let desiredThrust = this.baseThrust;
    if (input.supersonic) {
      desiredThrust = 1.1;
    } else if (input.turbo) {
      desiredThrust = Math.max(this.baseThrust, 0.85);
    }

    if (desiredThrust > this.effectiveThrust) {
      // Spool up fast to 100%, noticeably slower/heavier from 100% -> 110%
      const rate = this.effectiveThrust >= 1.0 ? 0.042 : 0.72;
      this.effectiveThrust = Math.min(desiredThrust, this.effectiveThrust + rate * dt);
    } else if (desiredThrust < this.effectiveThrust) {
      this.effectiveThrust = Math.max(desiredThrust, this.effectiveThrust - 1.15 * dt);
    }

    // 2. Aerodynamic Thrust vs Drag + Gravity Energy Exchange (diving speeds up, climbing slows down)
    _forward.set(0, 0, -1).applyQuaternion(this.quat);
    const gravity = CONFIG.flight.gravity;
    const stallSpeed = CONFIG.flight.stallSpeed;

    let thrustAccel = 0;
    if (this.effectiveThrust > 0) {
      if (this.effectiveThrust <= 1.0) {
        thrustAccel = 77 * Math.pow(this.effectiveThrust, 1.65);
      } else {
        const ab = (this.effectiveThrust - 1.0) / 0.1;
        thrustAccel = 77 + ab * 123;
      }
    }

    const dragAccel = 0.25 * this.speed + 0.0005 * this.speed * this.speed;
    // Diving (forward.y < 0) adds gravity acceleration; climbing (forward.y > 0) subtracts it
    const gravityAlongNose = -gravity * _forward.y;

    this.speed = Math.max(0, this.speed + (thrustAccel - dragAccel + gravityAlongNose) * dt);

    // 3. Lift & Stall Free-Fall Physics
    const liftRatio = Math.min(1, this.speed / stallSpeed);
    const liftFactor = liftRatio * liftRatio;
    this.isStalling = this.speed < stallSpeed;

    if (this.isStalling) {
      // Insufficient lift -> gravity pulls the goose into free fall
      this.sinkSpeed = Math.min(180, this.sinkSpeed + gravity * (1 - liftFactor) * dt);
    } else {
      // Full lift restored -> bleed off vertical sink rate smoothly
      this.sinkSpeed = Math.max(0, this.sinkSpeed - gravity * 1.4 * dt);
    }

    // Determine Flight Mode & Sonic Boom trigger
    this.prevModeName = this.modeName;
    if (this.isStalling) {
      this.modeName = 'STALL';
    } else if (this.speed >= CONFIG.flight.supersonicSpeedThreshold) {
      this.modeName = 'SUPERSONIC';
    } else if (this.effectiveThrust >= 0.72 || this.speed >= CONFIG.flight.modes.TURBO.minSpeed) {
      this.modeName = 'TURBO';
    } else {
      this.modeName = 'NORMAL';
    }

    let justWentSupersonic = false;
    if (this.modeName === 'SUPERSONIC' && this.prevModeName !== 'SUPERSONIC') {
      justWentSupersonic = true;
      this.audio.playSonicBoom();
      this.effects.triggerSonicBoom(this.pos, this.quat);
    }

    const modeSpec = CONFIG.flight.modes[this.modeName];

    // 4. Special Aerial Maneuvers (Barrel Roll & Vertical Loop)
    if (input.honkJustPressed) this.triggerHonk();
    if (input.barrelRollJustPressed) this.triggerBarrelRoll(input.roll >= 0 ? 1 : -1);
    if (input.loopJustPressed) this.triggerVerticalLoop();

    // 5. Rotation (Pitch, Yaw, Roll)
    const pitchInvert = SETTINGS.invertPitch ? -1 : 1;
    let pitchInput = input.pitch * pitchInvert;
    const yawInput = input.yaw;
    let rollInput = input.roll;

    // Automatic pitch rate during Vertical Loop (requires non-stalling airflow)
    if (this.loopTimer > 0) {
      this.loopTimer -= dt;
      const loopRate = (Math.PI * 2) / CONFIG.flight.verticalLoopDuration;
      _qPitch.setFromAxisAngle(_axisX, loopRate * dt);
      this.quat.multiply(_qPitch);
    } else {
      const controlAuth = 0.35 + 0.65 * liftFactor;
      const pitchDelta =
        pitchInput * CONFIG.flight.basePitchRate * modeSpec.turnScale * controlAuth * sens * dt;
      const yawDelta =
        -yawInput * CONFIG.flight.baseYawRate * modeSpec.turnScale * controlAuth * sens * dt;
      const rollDelta = -rollInput * CONFIG.flight.baseRollRate * controlAuth * sens * dt;

      // Gentle nose-drop stall torque when losing lift
      const stallPitchDrop =
        this.isStalling && Math.abs(pitchInput) < 0.1 ? -(1 - liftFactor) * 0.45 * dt : 0;

      _qPitch.setFromAxisAngle(_axisX, pitchDelta + stallPitchDrop);
      _qYaw.setFromAxisAngle(_axisY, yawDelta);
      _qRoll.setFromAxisAngle(_axisZ, rollDelta);

      this.quat.multiply(_qYaw).multiply(_qPitch).multiply(_qRoll).normalize();
    }

    // Comfort Mode gentle auto-level roll when not manually rolling
    if (SETTINGS.comfortMode && Math.abs(rollInput) < 0.08 && this.loopTimer <= 0) {
      _euler.setFromQuaternion(this.quat, 'YXZ');
      _euler.z = THREE.MathUtils.lerp(
        _euler.z,
        0,
        Math.min(1, dt * CONFIG.flight.comfortAutoLevelRate)
      );
      this.quat.setFromEuler(_euler);
    }

    // Visual banking + Barrel Roll on the goose mesh
    let visualRoll = THREE.MathUtils.clamp(-yawInput * 0.65, -0.75, 0.75);
    if (this.barrelRollTimer > 0) {
      this.barrelRollTimer = Math.max(0, this.barrelRollTimer - dt);
      const progress = 1 - this.barrelRollTimer / CONFIG.flight.barrelRollDuration;
      visualRoll += progress * Math.PI * 2 * this.barrelRollDir;

      // Lateral dodge boost during barrel roll
      _right.set(1, 0, 0).applyQuaternion(this.quat);
      this.pos.addScaledVector(
        _right,
        this.barrelRollDir * CONFIG.flight.barrelRollDodgeBoost * dt
      );
    }

    this.visualBank = THREE.MathUtils.lerp(this.visualBank, visualRoll, Math.min(1, dt * 12));
    this.gooseVisual.rotation.z = this.barrelRollTimer > 0 ? visualRoll : this.visualBank;

    // 6. Forward Translation + Free-Fall Sink & World Bounds
    _forward.set(0, 0, -1).applyQuaternion(this.quat);
    this.pos.addScaledVector(_forward, this.speed * dt);
    this.pos.y -= this.sinkSpeed * dt;

    // Ground handling: if stalling/0% power on ground, stop sinking & bleed residual speed; otherwise level off
    if (this.pos.y <= CONFIG.world.minAltitude) {
      this.pos.y = CONFIG.world.minAltitude;
      this.sinkSpeed = 0;
      if (this.effectiveThrust < 0.05) {
        this.speed = Math.max(0, this.speed - 38 * dt);
      } else {
        _euler.setFromQuaternion(this.quat, 'YXZ');
        if (_euler.x < 0.05) {
          _euler.x = THREE.MathUtils.lerp(_euler.x, 0.12, Math.min(1, dt * 8));
          this.quat.setFromEuler(_euler);
        }
      }
    } else if (this.pos.y > CONFIG.world.maxAltitude) {
      this.pos.y = CONFIG.world.maxAltitude;
      _euler.setFromQuaternion(this.quat, 'YXZ');
      if (_euler.x > -0.08) {
        _euler.x = THREE.MathUtils.lerp(_euler.x, -0.14, Math.min(1, dt * 6));
        this.quat.setFromEuler(_euler);
      }
    }

    // Soft outer turn-back boundary so player stays in the vast arena seamlessly
    const horizDistSq = this.pos.x * this.pos.x + this.pos.z * this.pos.z;
    const maxR = CONFIG.world.playRadius;
    if (horizDistSq > maxR * maxR) {
      const dist = Math.sqrt(horizDistSq);
      const factor = maxR / dist;
      this.pos.x *= factor;
      this.pos.z *= factor;
      // Gently turn toward center
      _flatLookDir.set(-this.pos.x, 0, -this.pos.z).normalize();
      _lookMat.lookAt(new THREE.Vector3(0, 0, 0), _flatLookDir, _worldUp);
      _targetRigQuat.setFromRotationMatrix(_lookMat);
      this.quat.slerp(_targetRigQuat, Math.min(1, dt * 2.5));
    }

    // 5. Update Goose Animation, Audio, Wing Trails, and Eye Lasers
    this.flightGroup.updateMatrixWorld(true);
    this.honkPulse = Math.max(0, this.honkPulse - dt * 4.2);
    this.hitShakeTimer = Math.max(0, this.hitShakeTimer - dt);

    const flapRate =
      this.modeName === 'STALL'
        ? 4.5
        : this.modeName === 'SUPERSONIC'
          ? 18
          : this.modeName === 'TURBO'
            ? 14
            : 9.5;
    updateGooseAnimation(this.gooseMesh, dt, {
      flapRate,
      flapAmp: this.modeName === 'STALL' ? 0.28 : 0.62,
      supersonic: this.modeName === 'SUPERSONIC',
      shooting: input.fire,
      honkPulse: this.honkPulse,
    });

    // Subtle periodic flap sound in normal flight
    this.flapSoundCooldown -= dt;
    if (this.modeName === 'NORMAL' && this.flapSoundCooldown <= 0) {
      this.audio.playFlap(0.11);
      this.flapSoundCooldown = 0.42;
    }

    const speedNorm = THREE.MathUtils.clamp(this.speed / CONFIG.flight.modes.SUPERSONIC.maxSpeed, 0, 1);
    this.audio.updateEngine(speedNorm, this.modeName, true);

    // Wingtip motion trails
    this.trailTimer -= dt;
    if (this.trailTimer <= 0) {
      this.trailTimer = this.modeName === 'SUPERSONIC' ? 0.018 : this.modeName === 'TURBO' ? 0.032 : 0.055;
      this.gooseMesh.leftWingTip.getWorldPosition(_leftTipPos);
      this.gooseMesh.rightWingTip.getWorldPosition(_rightTipPos);
      const streakLen = this.speed * (this.modeName === 'SUPERSONIC' ? 0.045 : 0.035);
      this.effects.spawnWingTrail(_leftTipPos, this.quat, streakLen, this.modeName);
      this.effects.spawnWingTrail(_rightTipPos, this.quat, streakLen, this.modeName);
    }

    // Laser Firing from Goose Eyes
    this.gooseMesh.leftEyeMuzzle.getWorldPosition(_leftEyePos);
    this.gooseMesh.rightEyeMuzzle.getWorldPosition(_rightEyePos);
    this.weapons.tryFirePlayer(
      dt,
      input.fire,
      _leftEyePos,
      _rightEyePos,
      _forward,
      this.speed
    );

    // 6. Camera / WebXR Rig Follow
    this._updateCameraRig(dt, isVR);

    return {
      justWentSupersonic,
      forward: _forward,
    };
  }

  _updateCameraRig(dt, isVR) {
    _forward.set(0, 0, -1).applyQuaternion(this.quat);
    _up.set(0, 1, 0).applyQuaternion(this.quat);

    const chaseDist = isVR ? 7.6 : 8.4;
    const chaseHeight = isVR ? 1.85 : 2.55;

    _targetRigPos
      .copy(this.pos)
      .addScaledVector(_forward, -chaseDist)
      .addScaledVector(_up, chaseHeight);

    // Subtle camera shake in Supersonic or on hit (suppressed in VR Comfort Mode!)
    if (!(isVR && SETTINGS.comfortMode)) {
      const shakeMag =
        (this.modeName === 'SUPERSONIC' ? 0.14 : 0) +
        (this.hitShakeTimer > 0 ? 0.38 : 0);
      if (shakeMag > 0) {
        _targetRigPos.x += (Math.random() - 0.5) * shakeMag;
        _targetRigPos.y += (Math.random() - 0.5) * shakeMag;
        _targetRigPos.z += (Math.random() - 0.5) * shakeMag;
      }
    }

    this.xrRig.position.lerp(_targetRigPos, Math.min(1, dt * (isVR ? 18 : 14)));

    if (isVR && SETTINGS.comfortMode) {
      // Comfort Mode: keep VR rig horizon completely level (zero roll), follow yaw & gentle pitch
      _euler.setFromQuaternion(this.quat, 'YXZ');
      _euler.z = 0;
      _euler.x = THREE.MathUtils.clamp(_euler.x, -0.85, 0.85);
      _targetRigQuat.setFromEuler(_euler);
      this.xrRig.quaternion.slerp(_targetRigQuat, Math.min(1, dt * 10));
    } else {
      this.xrRig.quaternion.slerp(this.quat, Math.min(1, dt * 12));
    }

    // Dynamic desktop FOV boost for exhilarating sense of speed
    if (!isVR) {
      const targetFov =
        this.modeName === 'SUPERSONIC' ? 92 : this.modeName === 'TURBO' ? 78 : 68;
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 6));
        this.camera.updateProjectionMatrix();
      }
    }
  }

  getDisplaySpeedKmh() {
    return Math.round(this.speed * CONFIG.flight.displayMultiplier);
  }

  getMach() {
    return (this.getDisplaySpeedKmh() / 1235).toFixed(2);
  }

  getThrustPercent() {
    return Math.round(this.effectiveThrust * 100);
  }
}
