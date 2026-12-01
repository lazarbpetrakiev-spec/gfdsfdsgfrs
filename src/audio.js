import { SETTINGS } from './config.js';

/**
 * Zero-dependency Web Audio procedural sound engine for SUPERSONIC GOOSE.
 * Synthesizes goose honks, wing flaps, lasers, explosions, jet turbine hum, and sonic booms.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;

    // Continuous engine hum nodes
    this.engineOsc = null;
    this.engineSub = null;
    this.engineNoise = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.isInitialized = false;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = SETTINGS.soundEnabled ? 0.5 : 0;
      this.master.connect(this.ctx.destination);

      this.noiseBuffer = this._createNoiseBuffer(1.5);
      this._setupEngineLoop();
      this.isInitialized = true;
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setEnabled(enabled) {
    SETTINGS.soundEnabled = enabled;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(enabled ? 0.5 : 0, this.ctx.currentTime, 0.04);
    }
  }

  _createNoiseBuffer(seconds) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _setupEngineLoop() {
    const now = this.ctx.currentTime;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.setValueAtTime(0.0001, now);
    this.engineGain.connect(this.master);

    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.setValueAtTime(95, now);

    this.engineSub = this.ctx.createOscillator();
    this.engineSub.type = 'triangle';
    this.engineSub.frequency.setValueAtTime(48, now);

    const oscFilter = this.ctx.createBiquadFilter();
    oscFilter.type = 'lowpass';
    oscFilter.frequency.setValueAtTime(340, now);

    const oscGain = this.ctx.createGain();
    oscGain.gain.value = 0.16;

    this.engineOsc.connect(oscFilter);
    this.engineSub.connect(oscFilter);
    oscFilter.connect(oscGain);
    oscGain.connect(this.engineGain);

    // Filtered wind / jet roar
    this.engineNoise = this.ctx.createBufferSource();
    this.engineNoise.buffer = this.noiseBuffer;
    this.engineNoise.loop = true;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'bandpass';
    this.engineFilter.frequency.setValueAtTime(420, now);
    this.engineFilter.Q.value = 0.85;

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.value = 0.35;

    this.engineNoise.connect(this.engineFilter);
    this.engineFilter.connect(noiseGain);
    noiseGain.connect(this.engineGain);

    this.engineOsc.start(now);
    this.engineSub.start(now);
    this.engineNoise.start(now);
  }

  updateEngine(speedNorm, modeName, isPlaying) {
    if (!this.isInitialized || !this.ctx || !SETTINGS.soundEnabled) return;
    const now = this.ctx.currentTime;

    if (!isPlaying) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
      return;
    }

    const modeBoost = modeName === 'SUPERSONIC' ? 1.0 : modeName === 'TURBO' ? 0.55 : 0.22;
    const targetGain = 0.06 + speedNorm * 0.12 + modeBoost * 0.18;
    const baseFreq = 75 + speedNorm * 165 + (modeName === 'SUPERSONIC' ? 115 : 0);
    const windFreq = 320 + speedNorm * 1400 + (modeName === 'SUPERSONIC' ? 950 : 0);

    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.06);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.engineSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.06);
    this.engineFilter.frequency.setTargetAtTime(windFreq, now, 0.06);
  }

  /**
   * Classic nasal brassy goose HONK!
   */
  playHonk(pitchScale = 1.0, volume = 0.55) {
    if (!SETTINGS.soundEnabled) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const formant = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'square';

    const f1 = 295 * pitchScale;
    osc1.frequency.setValueAtTime(f1 * 0.92, now);
    osc1.frequency.exponentialRampToValueAtTime(f1 * 1.18, now + 0.05);
    osc1.frequency.exponentialRampToValueAtTime(f1 * 0.86, now + 0.22);

    osc2.frequency.setValueAtTime(f1 * 1.49, now);
    osc2.frequency.exponentialRampToValueAtTime(f1 * 1.62, now + 0.06);
    osc2.frequency.exponentialRampToValueAtTime(f1 * 1.32, now + 0.22);

    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(980 * pitchScale, now);
    formant.frequency.exponentialRampToValueAtTime(720 * pitchScale, now + 0.22);
    formant.Q.value = 3.2;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.025);
    gain.gain.setValueAtTime(volume * 0.85, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc1.connect(formant);
    osc2.connect(formant);
    formant.connect(gain);
    gain.connect(this.master);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.26);
    osc2.stop(now + 0.26);
  }

  playFlap(volume = 0.16) {
    if (!SETTINGS.soundEnabled || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.13);
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);

    src.start(now, Math.random() * 0.5, 0.15);
  }

  playLaser() {
    if (!SETTINGS.soundEnabled) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1180 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.13);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playExplosion() {
    if (!SETTINGS.soundEnabled) return;
    this.init();
    if (!this.ctx || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;

    // Punchy sub boom
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(160, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.36);
    subGain.gain.setValueAtTime(0.55, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    sub.connect(subGain);
    subGain.connect(this.master);
    sub.start(now);
    sub.stop(now + 0.39);

    // Filtered noise burst
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 0.4);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.45, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.master);
    noise.start(now, 0, 0.43);

    // Comic tiny enemy squawk on pop
    setTimeout(() => this.playHonk(1.45 + Math.random() * 0.25, 0.22), 25);
  }

  playSonicBoom() {
    if (!SETTINGS.soundEnabled) return;
    this.init();
    if (!this.ctx || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;

    // Deep chest-thump shockwave
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.52);
    subGain.gain.setValueAtTime(0.75, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    sub.connect(subGain);
    subGain.connect(this.master);
    sub.start(now);
    sub.stop(now + 0.56);

    // Crack + air rush
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.48);
    filter.Q.value = 0.7;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.6, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.master);
    noise.start(now, 0, 0.52);

    // Triumphant heroic honk
    setTimeout(() => this.playHonk(1.08, 0.42), 55);
  }

  playWhoosh() {
    if (!SETTINGS.soundEnabled || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(300, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 0.16);
    filter.frequency.exponentialRampToValueAtTime(350, now + 0.34);
    filter.Q.value = 1.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    noise.start(now, 0.2, 0.38);
  }
}
