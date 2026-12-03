// audio.js — Pure offline WebAudio procedural sound effects & harbor chords (zero external audio files)

export class HarborSoundSynth {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggle() {
    this.enabled = !this.enabled;
    return this.enabled;
  }

  playTone(freq, durationSec, type = 'triangle', gainPeak = 0.06, delaySec = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playCoinChime() {
    this.playTone(987.77, 0.09, 'sine', 0.045, 0);
    this.playTone(1318.51, 0.14, 'sine', 0.04, 0.05);
  }

  playBuildThud() {
    this.playTone(196.0, 0.12, 'triangle', 0.08, 0);
    this.playTone(293.66, 0.14, 'triangle', 0.06, 0.06);
  }

  playLevelUp() {
    this.playTone(523.25, 0.11, 'triangle', 0.06, 0);
    this.playTone(659.25, 0.11, 'triangle', 0.06, 0.07);
    this.playTone(783.99, 0.2, 'triangle', 0.07, 0.14);
  }

  playWarningBell() {
    this.playTone(311.13, 0.22, 'sawtooth', 0.045, 0);
    this.playTone(277.18, 0.28, 'sawtooth', 0.045, 0.15);
  }
}
