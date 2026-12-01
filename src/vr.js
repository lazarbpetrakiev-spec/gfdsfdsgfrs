import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';

const _tempMatrix = new THREE.Matrix4();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();

/**
 * Full WebXR Device API manager and Meta Quest 3 controller input mapper.
 */
export class VRManager {
  constructor(renderer, xrRig) {
    this.renderer = renderer;
    this.xrRig = xrRig;
    this.isSupported = false;
    this.session = null;

    this.controllers = [];
    this.controllerGrips = [];
    this.laserRays = [];
    this.raycaster = new THREE.Raycaster();

    // Previous button states for edge-triggered actions
    this.prevLeftGrip = false;
    this.prevLoopBtn = false;
    this.prevHonkBtn = false;
    this.prevPauseBtn = false;
    this.prevSelectTrigger = false;

    this.onSessionStart = null;
    this.onSessionEnd = null;
    this.onSupportChecked = null;

    this._setupControllers();
  }

  async checkSupport() {
    if (!('xr' in navigator) || !navigator.xr) {
      this.isSupported = false;
      const reason = window.isSecureContext
        ? 'WebXR not available in this browser — Desktop mode ready!'
        : 'WebXR requires HTTPS (or localhost). Desktop mode ready!';
      this.onSupportChecked?.(false, reason);
      return false;
    }

    try {
      this.isSupported = await navigator.xr.isSessionSupported('immersive-vr');
      const msg = this.isSupported
        ? 'Meta Quest 3 / WebXR Immersive VR Ready!'
        : 'No VR headset detected — Desktop mode ready!';
      this.onSupportChecked?.(this.isSupported, msg);
      return this.isSupported;
    } catch (err) {
      this.isSupported = false;
      this.onSupportChecked?.(false, 'WebXR unavailable — Desktop mode ready!');
      return false;
    }
  }

  _setupControllers() {
    const modelFactory = new XRControllerModelFactory();
    const rayGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -18),
    ]);
    const rayMat = new THREE.LineBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.85,
    });

    for (let i = 0; i < 2; i++) {
      const controller = this.renderer.xr.getController(i);
      const rayLine = new THREE.Line(rayGeo, rayMat);
      rayLine.name = 'vr-pointer-ray';
      rayLine.visible = false;
      controller.add(rayLine);

      controller.addEventListener('connected', (event) => {
        controller.userData.handedness = event.data?.handedness || (i === 0 ? 'left' : 'right');
      });
      controller.addEventListener('disconnected', () => {
        delete controller.userData.handedness;
      });

      this.xrRig.add(controller);
      this.controllers.push(controller);
      this.laserRays.push(rayLine);

      const grip = this.renderer.xr.getControllerGrip(i);
      grip.add(modelFactory.createControllerModel(grip));
      this.xrRig.add(grip);
      this.controllerGrips.push(grip);
    }
  }

  async enterVR() {
    if (!this.isSupported || !navigator.xr) return false;
    if (this.session) return true;

    try {
      this.renderer.xr.setReferenceSpaceType('local-floor');
      const session = await navigator.xr.requestSession('immersive-vr', {
        optionalFeatures: ['local-floor', 'bounded-floor'],
      });
      this.session = session;
      session.addEventListener('end', () => {
        this.session = null;
        this.setMenuPointerVisible(false);
        this.onSessionEnd?.();
      });

      await this.renderer.xr.setSession(session);
      this.onSessionStart?.(session);
      return true;
    } catch (err) {
      console.warn('Failed to enter VR session:', err);
      return false;
    }
  }

  async exitVR() {
    if (this.session) {
      await this.session.end();
    }
  }

  isPresenting() {
    return this.renderer.xr.isPresenting;
  }

  setMenuPointerVisible(visible) {
    for (const line of this.laserRays) {
      line.visible = visible && this.isPresenting();
    }
  }

  /**
   * Reads live Meta Quest 3 controller thumbsticks, triggers, grips, and face buttons.
   */
  pollFlightInput(out) {
    const session = this.renderer.xr.getSession();
    if (!session || !session.inputSources) return;

    let leftPad = null;
    let rightPad = null;

    for (const source of session.inputSources) {
      if (!source.gamepad) continue;
      if (source.handedness === 'left') leftPad = source.gamepad;
      else if (source.handedness === 'right') rightPad = source.gamepad;
    }

    const deadzone = (v, dz = 0.14) => (Math.abs(v) < dz ? 0 : (v - Math.sign(v) * dz) / (1 - dz));

    const getStick = (pad) => {
      if (!pad || !pad.axes) return { x: 0, y: 0 };
      // Quest Touch Plus / WebXR standard xr-standard mapping uses axes[2], axes[3]
      const x = pad.axes.length >= 4 ? pad.axes[2] : pad.axes[0] || 0;
      const y = pad.axes.length >= 4 ? pad.axes[3] : pad.axes[1] || 0;
      return { x: deadzone(x), y: deadzone(y) };
    };

    const btnVal = (pad, idx) => (pad?.buttons?.[idx] ? pad.buttons[idx].value : 0);
    const btnPressed = (pad, idx) => Boolean(pad?.buttons?.[idx]?.pressed || btnVal(pad, idx) > 0.55);

    const lStick = getStick(leftPad);
    const rStick = getStick(rightPad);

    // Combined intuitive flight steering from both thumbsticks:
    // Left thumbstick: Pitch & Yaw; Right thumbstick: Flight direction (Yaw + Pitch)
    out.yaw += THREE.MathUtils.clamp(lStick.x + rStick.x, -1, 1);
    out.pitch += THREE.MathUtils.clamp(-lStick.y - rStick.y, -1, 1);

    // Triggers: Right Trigger or Left Trigger (alt weapon fire) shoots lasers
    const rTrigger = btnPressed(rightPad, 0);
    const lTrigger = btnPressed(leftPad, 0);
    if (rTrigger || lTrigger) {
      out.fire = true;
    }

    // Right Grip: Supersonic Boost! Light press or stick push also engages Turbo
    const rGripVal = btnVal(rightPad, 1);
    if (rGripVal > 0.55) {
      out.supersonic = true;
    } else if (rGripVal > 0.15) {
      out.turbo = true;
    }

    // Left Grip: Barrel Roll on press
    const lGripDown = btnPressed(leftPad, 1);
    if (lGripDown && !this.prevLeftGrip) {
      out.barrelRollJustPressed = true;
    }
    this.prevLeftGrip = lGripDown;

    // A (right[4]) or X (left[4]): Vertical Loop
    const loopDown = btnPressed(rightPad, 4) || btnPressed(leftPad, 4);
    if (loopDown && !this.prevLoopBtn) {
      out.loopJustPressed = true;
    }
    this.prevLoopBtn = loopDown;

    // B (right[5]): Goose HONK!
    const honkDown = btnPressed(rightPad, 5);
    if (honkDown && !this.prevHonkBtn) {
      out.honkJustPressed = true;
    }
    this.prevHonkBtn = honkDown;

    // Y (left[5]) or Thumbstick click: Pause menu in VR
    const pauseDown = btnPressed(leftPad, 5);
    if (pauseDown && !this.prevPauseBtn) {
      out.pauseJustPressed = true;
    }
    this.prevPauseBtn = pauseDown;
  }

  /**
   * Raycasts VR controllers against clickable 3D menu meshes.
   */
  pollMenuPointer(interactiveMeshes) {
    if (!this.isPresenting() || !interactiveMeshes.length) return { hovered: null, clicked: null };

    const session = this.renderer.xr.getSession();
    let triggerNow = false;
    if (session?.inputSources) {
      for (const s of session.inputSources) {
        if (s.gamepad?.buttons?.[0]?.pressed) {
          triggerNow = true;
        }
      }
    }

    const justClicked = triggerNow && !this.prevSelectTrigger;
    this.prevSelectTrigger = triggerNow;

    let hovered = null;
    for (const ctrl of this.controllers) {
      _tempMatrix.identity().extractRotation(ctrl.matrixWorld);
      _rayOrigin.setFromMatrixPosition(ctrl.matrixWorld);
      _rayDir.set(0, 0, -1).applyMatrix4(_tempMatrix).normalize();

      this.raycaster.set(_rayOrigin, _rayDir);
      const hits = this.raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length > 0) {
        hovered = hits[0].object;
        break;
      }
    }

    return {
      hovered,
      clicked: justClicked ? hovered : null,
    };
  }
}
