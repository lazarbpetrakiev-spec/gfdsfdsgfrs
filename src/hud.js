import * as THREE from 'three';
import { CONFIG, SETTINGS } from './config.js';

/**
 * Manages both Desktop HTML/CSS HUD/Overlays and 3D Spatial VR HUD/Menus inside WebXR.
 */
export class HUDManager {
  constructor(xrRig, callbacks) {
    this.xrRig = xrRig;
    this.callbacks = callbacks;

    // Desktop DOM refs
    this.dom = {
      hud: document.getElementById('hud'),
      thrust: document.getElementById('hud-thrust'),
      score: document.getElementById('hud-score'),
      kills: document.getElementById('hud-kills'),
      mode: document.getElementById('hud-mode'),
      speed: document.getElementById('hud-speed'),
      mach: document.getElementById('hud-mach'),
      speedBar: document.getElementById('hud-speed-bar'),
      weapon: document.getElementById('hud-weapon'),
      weaponBar: document.getElementById('hud-weapon-bar'),
      hitFlash: document.getElementById('hit-flash'),
      sonicFlash: document.getElementById('sonic-flash'),

      startScreen: document.getElementById('start-screen'),
      controlsScreen: document.getElementById('controls-screen'),
      pauseScreen: document.getElementById('pause-screen'),
      vrStatus: document.getElementById('vr-status'),

      btnStart: document.getElementById('btn-start'),
      btnEnterVR: document.getElementById('btn-enter-vr'),
      btnControls: document.getElementById('btn-controls'),
      btnControlsBack: document.getElementById('btn-controls-back'),
      btnResume: document.getElementById('btn-resume'),
      btnRestart: document.getElementById('btn-restart'),
      btnPauseVR: document.getElementById('btn-pause-vr'),
      btnQuit: document.getElementById('btn-quit'),
      btnHudVR: document.getElementById('btn-hud-vr'),
      btnHudPause: document.getElementById('btn-hud-pause'),

      pauseScore: document.getElementById('pause-score'),
      pauseKills: document.getElementById('pause-kills'),

      optSens: document.getElementById('opt-sens'),
      valSens: document.getElementById('val-sens'),
      optComfort: document.getElementById('opt-comfort'),
      optInvert: document.getElementById('opt-invert'),
      optSound: document.getElementById('opt-sound'),

      optPauseSens: document.getElementById('opt-pause-sens'),
      valPauseSens: document.getElementById('val-pause-sens'),
      optPauseComfort: document.getElementById('opt-pause-comfort'),
      optPauseInvert: document.getElementById('opt-pause-invert'),
    };

    this._bindDOMEvents();

    // 3D VR Spatial HUD (for playing in VR)
    this.vrHudTimer = 0;
    this._createVRHud();

    // 3D VR Interactive Menu (for Start / Pause / Controls inside VR)
    this.vrInteractiveButtons = [];
    this._createVRMenu();
  }

  _bindDOMEvents() {
    this.dom.btnStart.addEventListener('click', () => this.callbacks.onStartGame());
    this.dom.btnEnterVR.addEventListener('click', () => this.callbacks.onEnterVR());
    this.dom.btnHudVR.addEventListener('click', () => this.callbacks.onEnterVR());
    this.dom.btnPauseVR.addEventListener('click', () => this.callbacks.onEnterVR());

    this.dom.btnControls.addEventListener('click', () => this.callbacks.onOpenControls());
    this.dom.btnControlsBack.addEventListener('click', () => this.callbacks.onCloseControls());

    this.dom.btnHudPause.addEventListener('click', () => this.callbacks.onPause());
    this.dom.btnResume.addEventListener('click', () => this.callbacks.onResume());
    this.dom.btnRestart.addEventListener('click', () => this.callbacks.onRestart());
    this.dom.btnQuit.addEventListener('click', () => this.callbacks.onQuitToMenu());

    const syncSettingsUI = () => {
      this.dom.optSens.value = String(SETTINGS.sensitivity);
      this.dom.valSens.textContent = SETTINGS.sensitivity.toFixed(1);
      this.dom.optPauseSens.value = String(SETTINGS.sensitivity);
      this.dom.valPauseSens.textContent = SETTINGS.sensitivity.toFixed(1);

      this.dom.optComfort.checked = SETTINGS.comfortMode;
      this.dom.optPauseComfort.checked = SETTINGS.comfortMode;
      this.dom.optInvert.checked = SETTINGS.invertPitch;
      this.dom.optPauseInvert.checked = SETTINGS.invertPitch;
      this.dom.optSound.checked = SETTINGS.soundEnabled;
    };

    this.dom.optSens.addEventListener('input', (e) => {
      SETTINGS.sensitivity = parseFloat(e.target.value);
      syncSettingsUI();
    });
    this.dom.optPauseSens.addEventListener('input', (e) => {
      SETTINGS.sensitivity = parseFloat(e.target.value);
      syncSettingsUI();
    });
    this.dom.optComfort.addEventListener('change', (e) => {
      SETTINGS.comfortMode = e.target.checked;
      syncSettingsUI();
    });
    this.dom.optPauseComfort.addEventListener('change', (e) => {
      SETTINGS.comfortMode = e.target.checked;
      syncSettingsUI();
    });
    this.dom.optInvert.addEventListener('change', (e) => {
      SETTINGS.invertPitch = e.target.checked;
      syncSettingsUI();
    });
    this.dom.optPauseInvert.addEventListener('change', (e) => {
      SETTINGS.invertPitch = e.target.checked;
      syncSettingsUI();
    });
    this.dom.optSound.addEventListener('change', (e) => {
      this.callbacks.onToggleSound(e.target.checked);
      syncSettingsUI();
    });

    syncSettingsUI();
  }

  setVRStatus(supported, message) {
    this.dom.vrStatus.textContent = message;
    this.dom.vrStatus.classList.toggle('ready', supported);
    this.dom.vrStatus.classList.toggle('warn', !supported);

    for (const btn of [this.dom.btnEnterVR, this.dom.btnHudVR, this.dom.btnPauseVR]) {
      btn.disabled = !supported;
      btn.title = supported ? 'Launch WebXR Immersive VR' : message;
    }
  }

  setScreenState(state, isVR, stats = { score: 0, kills: 0 }) {
    // Desktop overlays (hidden when in VR or based on game state)
    this.dom.startScreen.classList.toggle('hidden', isVR || state !== 'MENU');
    this.dom.controlsScreen.classList.toggle('hidden', isVR || state !== 'CONTROLS');
    this.dom.pauseScreen.classList.toggle('hidden', isVR || state !== 'PAUSED');
    this.dom.hud.classList.toggle('hidden', isVR || state !== 'PLAYING');

    if (state === 'PAUSED') {
      this.dom.pauseScore.textContent = String(stats.score);
      this.dom.pauseKills.textContent = String(stats.kills);
    }

    // 3D VR HUD & VR Menus
    this.vrHudPlane.visible = isVR && state === 'PLAYING';
    this.vrMenuGroup.visible = isVR && state !== 'PLAYING';

    if (this.vrMenuGroup.visible) {
      this._refreshVRMenuContent(state, stats);
    }
  }

  triggerHitFlash() {
    this.dom.hitFlash.style.opacity = '1';
    setTimeout(() => {
      this.dom.hitFlash.style.opacity = '0';
    }, 150);
  }

  triggerSonicFlash() {
    this.dom.sonicFlash.style.opacity = '1';
    setTimeout(() => {
      this.dom.sonicFlash.style.opacity = '0';
    }, 240);
  }

  updateLiveHUD(dt, { thrustPercent, speedKmh, mach, modeName, score, kills, isFiring, weaponCharge, isVR }) {
    if (!isVR) {
      this.dom.thrust.textContent = `${thrustPercent}%`;
      this.dom.score.textContent = String(score);
      this.dom.kills.textContent = String(kills);
      this.dom.speed.textContent = String(speedKmh);
      this.dom.mach.textContent = `MACH ${mach}`;

      const maxDisplay = CONFIG.flight.modes.SUPERSONIC.maxSpeed * CONFIG.flight.displayMultiplier;
      this.dom.speedBar.style.width = `${Math.min(100, (speedKmh / maxDisplay) * 100)}%`;

      if (this.dom.mode.textContent !== modeName) {
        this.dom.mode.textContent = modeName;
        this.dom.mode.className = `hud-mode-badge mode-${modeName.toLowerCase()}`;
      }

      this.dom.weapon.textContent = isFiring ? 'FIRING!' : 'READY';
      this.dom.weapon.className = `hud-weapon-status ${isFiring ? 'firing' : 'ready'}`;
      this.dom.weaponBar.style.width = `${Math.round(weaponCharge * 100)}%`;
      return;
    }

    // Throttled 3D VR HUD Canvas redraw (~16 Hz)
    this.vrHudTimer -= dt;
    if (this.vrHudTimer <= 0) {
      this.vrHudTimer = 0.06;
      this._drawVRHud({ thrustPercent, speedKmh, mach, modeName, score, kills, isFiring });
    }
  }

  _createVRHud() {
    this.vrHudCanvas = document.createElement('canvas');
    this.vrHudCanvas.width = 640;
    this.vrHudCanvas.height = 180;
    this.vrHudCtx = this.vrHudCanvas.getContext('2d');

    this.vrHudTex = new THREE.CanvasTexture(this.vrHudCanvas);
    this.vrHudTex.colorSpace = THREE.SRGBColorSpace;

    this.vrHudPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 0.44),
      new THREE.MeshBasicMaterial({
        map: this.vrHudTex,
        transparent: true,
        depthWrite: false,
      })
    );
    // Positioned cleanly in lower peripheral VR view
    this.vrHudPlane.position.set(0, -0.45, -2.15);
    this.vrHudPlane.rotation.x = -0.25;
    this.vrHudPlane.visible = false;
    this.xrRig.add(this.vrHudPlane);
  }

  _drawVRHud({ thrustPercent, speedKmh, mach, modeName, score, kills, isFiring }) {
    const ctx = this.vrHudCtx;
    const w = this.vrHudCanvas.width;
    const h = this.vrHudCanvas.height;

    ctx.clearRect(0, 0, w, h);

    // Translucent futuristic cockpit frame
    ctx.fillStyle = 'rgba(8, 20, 44, 0.72)';
    ctx.strokeStyle = modeName === 'SUPERSONIC' ? '#38e8ff' : 'rgba(125, 226, 255, 0.55)';
    ctx.lineWidth = 4;
    roundRect(ctx, 4, 4, w - 8, h - 8, 22);
    ctx.fill();
    ctx.stroke();

    // Left: Speed, Thrust & Mode
    ctx.fillStyle = '#a6c4e0';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('AIRSPEED', 26, 36);

    ctx.fillStyle = '#ff2e4c';
    ctx.font = '900 20px sans-serif';
    ctx.fillText(`THRUST ${thrustPercent}%`, 155, 36);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px sans-serif';
    ctx.fillText(`${speedKmh}`, 26, 84);

    ctx.fillStyle = '#38e8ff';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`km/h  •  MACH ${mach}`, 26, 114);

    // Mode pill
    const modeColor =
      modeName === 'STALL'
        ? '#ff2e4c'
        : modeName === 'SUPERSONIC'
          ? '#38e8ff'
          : modeName === 'TURBO'
            ? '#ffd43b'
            : '#38f28d';
    ctx.fillStyle = modeColor;
    ctx.font = '900 24px sans-serif';
    ctx.fillText(modeName, 26, 152);

    // Center/Right: Score & Kills
    ctx.fillStyle = '#a6c4e0';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('SCORE', 340, 36);
    ctx.fillStyle = '#ffd43b';
    ctx.font = '900 40px sans-serif';
    ctx.fillText(String(score), 340, 80);

    ctx.fillStyle = '#a6c4e0';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('GEESE DOWN', 340, 118);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 32px sans-serif';
    ctx.fillText(String(kills), 340, 154);

    // Laser status badge
    ctx.fillStyle = isFiring ? '#ff3b5c' : '#38e8ff';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(isFiring ? 'LASER: FIRING' : 'LASER: READY', 480, 152);

    this.vrHudTex.needsUpdate = true;
  }

  _createVRMenu() {
    this.vrMenuGroup = new THREE.Group();
    this.vrMenuGroup.position.set(0, 0.45, -3.1);
    this.vrMenuGroup.visible = false;
    this.xrRig.add(this.vrMenuGroup);

    // Header board
    this.vrHeaderCanvas = document.createElement('canvas');
    this.vrHeaderCanvas.width = 768;
    this.vrHeaderCanvas.height = 300;
    this.vrHeaderCtx = this.vrHeaderCanvas.getContext('2d');
    this.vrHeaderTex = new THREE.CanvasTexture(this.vrHeaderCanvas);
    this.vrHeaderTex.colorSpace = THREE.SRGBColorSpace;

    const headerMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.5, 0.98),
      new THREE.MeshBasicMaterial({ map: this.vrHeaderTex, transparent: true })
    );
    headerMesh.position.set(0, 0.85, 0);
    this.vrMenuGroup.add(headerMesh);

    // Button pool (up to 4 stacked buttons)
    this.vrButtonMeshes = [];
    for (let i = 0; i < 4; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 96;
      const ctx = canvas.getContext('2d');
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;

      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1.65, 0.31),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true })
      );
      mesh.position.set(0, 0.15 - i * 0.37, 0.02);
      mesh.userData = { canvas, ctx, tex, label: '', action: null, hovered: false, accent: '#ff7b1c' };
      this.vrMenuGroup.add(mesh);
      this.vrButtonMeshes.push(mesh);
      this.vrInteractiveButtons.push(mesh);
    }
  }

  _refreshVRMenuContent(state, stats) {
    const ctx = this.vrHeaderCtx;
    const w = this.vrHeaderCanvas.width;
    const h = this.vrHeaderCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(10, 22, 46, 0.88)';
    ctx.strokeStyle = '#38e8ff';
    ctx.lineWidth = 6;
    roundRect(ctx, 6, 6, w - 12, h - 12, 28);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    if (state === 'MENU') {
      ctx.fillStyle = '#38e8ff';
      ctx.font = '900 58px sans-serif';
      ctx.fillText('SUPERSONIC GOOSE', w / 2, 92);
      ctx.fillStyle = '#ffd43b';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('META QUEST 3 WEBXR FLIGHT COMBAT', w / 2, 146);
      ctx.fillStyle = '#c8e0f4';
      ctx.font = '22px sans-serif';
      ctx.fillText('Triggers: Lasers • R-Grip: Supersonic • L-Grip: Barrel Roll', w / 2, 208);
      ctx.fillText('Thumbsticks: Steer • A/X: Loop • B: HONK • Y: Pause', w / 2, 246);

      this._setVRButtons([
        { label: 'START GAME', accent: '#ff7b1c', action: () => this.callbacks.onStartGame() },
        {
          label: `COMFORT MODE: ${SETTINGS.comfortMode ? 'ON' : 'OFF'}`,
          accent: '#38e8ff',
          action: () => {
            SETTINGS.comfortMode = !SETTINGS.comfortMode;
            this._refreshVRMenuContent('MENU', stats);
          },
        },
        { label: 'EXIT VR', accent: '#ff3b5c', action: () => this.callbacks.onExitVR() },
      ]);
    } else {
      ctx.fillStyle = '#38e8ff';
      ctx.font = '900 52px sans-serif';
      ctx.fillText('FLIGHT PAUSED', w / 2, 88);
      ctx.fillStyle = '#ffd43b';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText(`SCORE: ${stats.score}   •   GEESE DOWN: ${stats.kills}`, w / 2, 165);
      ctx.fillStyle = '#c8e0f4';
      ctx.font = '22px sans-serif';
      ctx.fillText('Point controller ray & pull trigger to select', w / 2, 232);

      this._setVRButtons([
        { label: 'RESUME FLIGHT', accent: '#38f28d', action: () => this.callbacks.onResume() },
        { label: 'RESTART', accent: '#ff7b1c', action: () => this.callbacks.onRestart() },
        {
          label: `COMFORT MODE: ${SETTINGS.comfortMode ? 'ON' : 'OFF'}`,
          accent: '#38e8ff',
          action: () => {
            SETTINGS.comfortMode = !SETTINGS.comfortMode;
            this._refreshVRMenuContent('PAUSED', stats);
          },
        },
        { label: 'EXIT VR', accent: '#ff3b5c', action: () => this.callbacks.onExitVR() },
      ]);
    }

    this.vrHeaderTex.needsUpdate = true;
  }

  _setVRButtons(configs) {
    for (let i = 0; i < this.vrButtonMeshes.length; i++) {
      const mesh = this.vrButtonMeshes[i];
      const cfg = configs[i];
      if (!cfg) {
        mesh.visible = false;
        mesh.userData.action = null;
        continue;
      }
      mesh.visible = true;
      mesh.userData.label = cfg.label;
      mesh.userData.accent = cfg.accent;
      mesh.userData.action = cfg.action;
      this._redrawVRButton(mesh);
    }
  }

  _redrawVRButton(mesh) {
    const { canvas, ctx, tex, label, accent, hovered } = mesh.userData;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = hovered ? accent : 'rgba(18, 36, 68, 0.92)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    roundRect(ctx, 5, 5, canvas.width - 10, canvas.height - 10, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hovered ? '#081224' : '#ffffff';
    ctx.font = '900 32px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 2);
    tex.needsUpdate = true;
  }

  updateVRMenuPointer(vrManager) {
    if (!this.vrMenuGroup.visible) return;
    const activeMeshes = this.vrButtonMeshes.filter((m) => m.visible);
    const { hovered, clicked } = vrManager.pollMenuPointer(activeMeshes);

    for (const m of activeMeshes) {
      const shouldHover = m === hovered;
      if (m.userData.hovered !== shouldHover) {
        m.userData.hovered = shouldHover;
        m.scale.setScalar(shouldHover ? 1.06 : 1.0);
        this._redrawVRButton(m);
      }
    }

    if (clicked && clicked.userData.action) {
      clicked.userData.action();
    }
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
