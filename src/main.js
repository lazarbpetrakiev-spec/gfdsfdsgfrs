import * as THREE from 'three';
import { CONFIG } from './config.js';
import { AudioEngine } from './audio.js';
import { createWorld } from './world.js';
import { EffectsManager } from './effects.js';
import { WeaponSystem } from './weapons.js';
import { EnemyManager } from './enemies.js';
import { PlayerController } from './player.js';
import { VRManager } from './vr.js';
import { HUDManager } from './hud.js';
import { updateGooseAnimation } from './goose.js';

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  68,
  window.innerWidth / window.innerHeight,
  0.2,
  12500
);

// WebXR rig carries HMD camera and Quest 3 controllers
const xrRig = new THREE.Group();
xrRig.add(camera);
scene.add(xrRig);

// Core Systems
const audio = new AudioEngine();
const world = createWorld(scene);
const effects = new EffectsManager(scene);
const weapons = new WeaponSystem(scene, effects, audio);
const enemies = new EnemyManager(scene, effects, audio, weapons);
const player = new PlayerController(scene, camera, xrRig, audio, effects, weapons);
const vrManager = new VRManager(renderer, xrRig);

// Game State
let gameState = 'MENU'; // 'MENU' | 'CONTROLS' | 'PLAYING' | 'PAUSED'
let prevStateBeforeControls = 'MENU';
let score = 0;
let kills = 0;
let menuOrbitAngle = 0;

// Desktop Input State
const keys = new Set();
const justPressedKeys = new Set();
let mouseSteerX = 0;
let mouseSteerY = 0;
let mouseActive = false;
let mouseDown = false;

const hud = new HUDManager(xrRig, {
  onStartGame: () => startGame(),
  onEnterVR: async () => {
    audio.init();
    await vrManager.enterVR();
  },
  onExitVR: async () => {
    await vrManager.exitVR();
  },
  onOpenControls: () => {
    prevStateBeforeControls = gameState;
    setGameState('CONTROLS');
  },
  onCloseControls: () => {
    setGameState(prevStateBeforeControls);
  },
  onPause: () => {
    if (gameState === 'PLAYING') setGameState('PAUSED');
  },
  onResume: () => {
    if (gameState === 'PAUSED') {
      audio.init();
      setGameState('PLAYING');
    }
  },
  onRestart: () => startGame(),
  onQuitToMenu: () => setGameState('MENU'),
  onToggleSound: (enabled) => audio.setEnabled(enabled),
});

function setGameState(nextState) {
  gameState = nextState;
  const isVR = vrManager.isPresenting();
  hud.setScreenState(gameState, isVR, { score, kills });
  vrManager.setMenuPointerVisible(isVR && gameState !== 'PLAYING');

  if (gameState !== 'PLAYING') {
    audio.updateEngine(0, 'NORMAL', false);
  }
}

function startGame() {
  audio.init();
  score = 0;
  kills = 0;
  player.reset();
  weapons.reset();
  enemies.reset(player.pos);
  setGameState('PLAYING');
  audio.playHonk(1.0, 0.55);
}

// VR Session Hooks
vrManager.onSupportChecked = (supported, message) => {
  hud.setVRStatus(supported, message);
};

vrManager.onSessionStart = () => {
  if (gameState === 'CONTROLS') gameState = 'MENU';
  player._syncRigImmediate();
  setGameState(gameState);
};

vrManager.onSessionEnd = () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  setGameState(gameState);
};

vrManager.checkSupport();

// Desktop Keyboard & Mouse Listeners
window.addEventListener('resize', () => {
  if (!vrManager.isPresenting()) {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
});

window.addEventListener('keydown', (e) => {
  if (!e.repeat) {
    justPressedKeys.add(e.code);
  }
  keys.add(e.code);

  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (gameState === 'PLAYING') setGameState('PAUSED');
    else if (gameState === 'PAUSED') setGameState('PLAYING');
    else if (gameState === 'CONTROLS') setGameState(prevStateBeforeControls);
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

window.addEventListener('blur', () => {
  keys.clear();
  mouseDown = false;
  mouseActive = false;
});

canvas.addEventListener('mousedown', (e) => {
  if (e.button === 0 && gameState === 'PLAYING') {
    audio.init();
    mouseDown = true;
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouseDown = false;
});

window.addEventListener('mousemove', (e) => {
  if (gameState !== 'PLAYING' || vrManager.isPresenting()) return;
  const nx = (e.clientX / window.innerWidth) * 2 - 1;
  const ny = (e.clientY / window.innerHeight) * 2 - 1;
  const dz = 0.08;
  mouseSteerX = Math.abs(nx) < dz ? 0 : (nx - Math.sign(nx) * dz) / (1 - dz);
  mouseSteerY = Math.abs(ny) < dz ? 0 : (ny - Math.sign(ny) * dz) / (1 - dz);
  mouseActive = true;
});

// Unified Input Frame Buffer (reused each tick for zero GC)
const frameInput = {
  pitch: 0,
  yaw: 0,
  roll: 0,
  throttleDelta: 0,
  turbo: false,
  supersonic: false,
  fire: false,
  honkJustPressed: false,
  barrelRollJustPressed: false,
  loopJustPressed: false,
  pauseJustPressed: false,
};

function collectInput(isVR) {
  frameInput.pitch = 0;
  frameInput.yaw = 0;
  frameInput.roll = 0;
  frameInput.throttleDelta = 0;
  frameInput.turbo = false;
  frameInput.supersonic = false;
  frameInput.fire = false;
  frameInput.honkJustPressed = false;
  frameInput.barrelRollJustPressed = false;
  frameInput.loopJustPressed = false;
  frameInput.pauseJustPressed = false;

  // Desktop keyboard & mouse
  if (keys.has('KeyW')) frameInput.throttleDelta += 1;
  if (keys.has('KeyS')) frameInput.throttleDelta -= 1;
  if (keys.has('ArrowUp')) frameInput.pitch += 1;
  if (keys.has('ArrowDown')) frameInput.pitch -= 1;
  if (keys.has('KeyA')) frameInput.roll -= 1;
  if (keys.has('KeyD')) frameInput.roll += 1;
  if (keys.has('KeyQ') || keys.has('ArrowLeft')) frameInput.yaw -= 1;
  if (keys.has('KeyE') || keys.has('ArrowRight')) frameInput.yaw += 1;

  if (mouseActive && !isVR) {
    frameInput.yaw = THREE.MathUtils.clamp(frameInput.yaw + mouseSteerX * 0.9, -1, 1);
    frameInput.pitch = THREE.MathUtils.clamp(frameInput.pitch - mouseSteerY * 0.9, -1, 1);
  }

  // Shift enables 110% Supersonic thrust; Space intentionally does nothing
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) frameInput.supersonic = true;
  if (mouseDown || keys.has('KeyF')) frameInput.fire = true;

  if (justPressedKeys.has('KeyH')) frameInput.honkJustPressed = true;
  if (justPressedKeys.has('KeyR')) frameInput.barrelRollJustPressed = true;
  if (justPressedKeys.has('KeyL')) frameInput.loopJustPressed = true;

  // Meta Quest 3 WebXR controller inputs
  if (isVR) {
    vrManager.pollFlightInput(frameInput);
  }

  justPressedKeys.clear();
}

// Initialize ambient enemy geese for the background menu showcase
enemies.reset(player.pos);

const _menuUpAxis = new THREE.Vector3(0, 1, 0);
const _menuForward = new THREE.Vector3(0, 0, -1);

let lastTime = performance.now();

renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  const isVR = vrManager.isPresenting();
  world.update(dt);

  if (gameState === 'PLAYING') {
    collectInput(isVR);

    if (frameInput.pauseJustPressed) {
      setGameState('PAUSED');
      renderer.render(scene, camera);
      return;
    }

    const flightStatus = player.update(dt, frameInput, isVR);

    if (flightStatus.justWentSupersonic && !isVR) {
      hud.triggerSonicFlash();
    }

    enemies.update(dt, player.pos, flightStatus.forward, frameInput.fire);

    weapons.update(
      dt,
      enemies.enemies,
      player.pos,
      (killedEnemy) => {
        enemies.killEnemy(killedEnemy);
        kills += 1;
        const bonus = player.modeName === 'SUPERSONIC' ? CONFIG.enemies.supersonicBonus : 0;
        score += CONFIG.enemies.scorePerKill + bonus;
      },
      () => {
        player.onHitByEnemy();
        if (!isVR) hud.triggerHitFlash();
      }
    );

    effects.update(dt, player.pos, player.quat, player.speed, player.modeName);

    hud.updateLiveHUD(dt, {
      thrustPercent: player.getThrustPercent(),
      speedKmh: player.getDisplaySpeedKmh(),
      mach: player.getMach(),
      modeName: player.modeName,
      score,
      kills,
      isFiring: frameInput.fire,
      weaponCharge: weapons.getCooldownFraction(),
      isVR,
    });
  } else {
    // Gentle scenic camera & goose showcase while in menus
    menuOrbitAngle += dt * 0.22;
    updateGooseAnimation(player.gooseMesh, dt, { flapRate: 8, flapAmp: 0.55 });
    if (!isVR) {
      player.pos.set(0, CONFIG.world.spawnAltitude, 0);
      player.quat.setFromAxisAngle(_menuUpAxis, menuOrbitAngle);
      xrRig.position.set(
        Math.sin(menuOrbitAngle) * 14,
        CONFIG.world.spawnAltitude + 4,
        Math.cos(menuOrbitAngle) * 14
      );
      xrRig.lookAt(0, CONFIG.world.spawnAltitude + 1, 0);
    } else {
      hud.updateVRMenuPointer(vrManager);
    }

    // Keep enemy geese soaring playfully in the background
    enemies.update(dt, player.pos, _menuForward, false);
    effects.update(dt, player.pos, player.quat, 45, 'NORMAL');
  }

  renderer.render(scene, camera);
});
