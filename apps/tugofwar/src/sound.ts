const STORAGE_KEY = "tugofwar:muted";

function readInitialMuted(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function saveMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, muted ? "1" : "0");
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export class SoundFX {
  muted: boolean;

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastPullAt = 0;
  private lastConfirmAt = 0;
  private lastTensionAt = 0;
  private lastVictoryAt = 0;
  private pullStreak = 0;

  constructor() {
    this.muted = typeof window !== "undefined" ? readInitialMuted() : false;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    saveMuted(this.muted);
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.72, now, 0.015);
    }
    if (!this.muted) {
      this.ensureContext();
      this.playConfirm();
    }
    return this.muted;
  }

  unlock() {
    if (!this.muted) this.ensureContext();
  }

  playCountdown(go: boolean) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    const end = t + (go ? 0.24 : 0.11);
    tone.frequency.value = go ? 1240 : 740;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    tone.connect(gain).connect(this.masterGain);
    tone.start(t);
    tone.stop(end);
  }

  playPull(team: 0 | 1, intensity = 1): void {
    if (this.muted) return;
    const nowMs = performance.now();
    // Rate-limit rapid mashing so audio stays crisp and punchy without clipping.
    if (nowMs - this.lastPullAt < 44) return;
    const dt = nowMs - this.lastPullAt;
    this.pullStreak = dt < 220 ? Math.min(8, this.pullStreak + 1) : 0;
    this.lastPullAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== "running") return;

    const t = ctx.currentTime;
    const clampedIntensity = Math.max(0.5, Math.min(1.8, intensity));
    const streakDuck = 1 / (1 + this.pullStreak * 0.06);
    const pitchJitter = 0.96 + Math.random() * 0.08;

    const out = this.createPanner(ctx, team === 0 ? -0.3 : 0.3);
    out.connect(this.masterGain);

    // 1. Tactile low clay/leather thump
    const thumpOsc = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thumpOsc.type = "triangle";
    const baseHz = (team === 0 ? 132 : 150) * pitchJitter;
    thumpOsc.frequency.setValueAtTime(baseHz, t);
    thumpOsc.frequency.exponentialRampToValueAtTime(baseHz * 0.42, t + 0.085);

    const thumpPeak = 0.28 * clampedIntensity * streakDuck;
    thumpGain.gain.setValueAtTime(0.0001, t);
    thumpGain.gain.linearRampToValueAtTime(thumpPeak, t + 0.006);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);

    thumpOsc.connect(thumpGain);
    thumpGain.connect(out);
    thumpOsc.start(t);
    thumpOsc.stop(t + 0.11);

    // 2. Hemp rope fiber creak (bandpass filtered noise burst with pitch sweep)
    const noiseBuf = this.getNoiseBuffer(ctx);
    if (noiseBuf) {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      const startOffset = Math.random() * 0.35;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.setValueAtTime(4.2, t);
      const creakStart = (team === 0 ? 340 : 410) * pitchJitter;
      filter.frequency.setValueAtTime(creakStart, t);
      filter.frequency.exponentialRampToValueAtTime(creakStart * 1.48, t + 0.065);

      const creakGain = ctx.createGain();
      const creakPeak = 0.16 * clampedIntensity * streakDuck;
      creakGain.gain.setValueAtTime(0.0001, t);
      creakGain.gain.linearRampToValueAtTime(creakPeak, t + 0.01);
      creakGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);

      noise.connect(filter);
      filter.connect(creakGain);
      creakGain.connect(out);
      noise.start(t, startOffset, 0.09);
      noise.stop(t + 0.095);
    }

    // 3. Subtle woody snap transient
    const snapOsc = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snapOsc.type = "sine";
    const snapHz = (team === 0 ? 520 : 600) * pitchJitter;
    snapOsc.frequency.setValueAtTime(snapHz, t);
    snapOsc.frequency.exponentialRampToValueAtTime(snapHz * 0.55, t + 0.028);

    snapGain.gain.setValueAtTime(0.0001, t);
    snapGain.gain.linearRampToValueAtTime(0.055 * clampedIntensity * streakDuck, t + 0.002);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);

    snapOsc.connect(snapGain);
    snapGain.connect(out);
    snapOsc.start(t);
    snapOsc.stop(t + 0.04);

    // Clean up temporary panner node after tail completes
    window.setTimeout(() => {
      try {
        out.disconnect();
      } catch {
        // Already disconnected
      }
    }, 180);
  }

  playConfirm(): void {
    if (this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastConfirmAt < 65) return;
    this.lastConfirmAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== "running") return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(1046.5, t);
    osc.frequency.exponentialRampToValueAtTime(1318.5, t + 0.032);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.048, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.085);
  }

  playTension(): void {
    if (this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastTensionAt < 900) return;
    this.lastTensionAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== "running") return;

    const t = ctx.currentTime;
    // Double stadium kettle-drum beat
    const beats = [
      { offset: 0, hz: 108, peak: 0.22 },
      { offset: 0.16, hz: 122, peak: 0.28 },
    ];
    for (const beat of beats) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(beat.hz, t + beat.offset);
      osc.frequency.exponentialRampToValueAtTime(beat.hz * 0.56, t + beat.offset + 0.17);

      gain.gain.setValueAtTime(0.0001, t + beat.offset);
      gain.gain.linearRampToValueAtTime(beat.peak, t + beat.offset + 0.009);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + beat.offset + 0.19);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t + beat.offset);
      osc.stop(t + beat.offset + 0.21);
    }

    // Subtle rising tension swell (filtered noise)
    const noiseBuf = this.getNoiseBuffer(ctx);
    if (noiseBuf) {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.setValueAtTime(2.5, t);
      filter.frequency.setValueAtTime(480, t);
      filter.frequency.exponentialRampToValueAtTime(1600, t + 0.34);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.055, t + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      noise.start(t, 0, 0.4);
      noise.stop(t + 0.42);
    }
  }

  playVictory(): void {
    if (this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastVictoryAt < 700) return;
    this.lastVictoryAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || ctx.state !== "running") return;

    const t = ctx.currentTime;

    // 1. Crisp referee pea-whistle (dual high sines + fast trill LFO)
    const whistleA = ctx.createOscillator();
    const whistleB = ctx.createOscillator();
    const trill = ctx.createOscillator();
    const trillDepth = ctx.createGain();
    const whistleGain = ctx.createGain();

    whistleA.type = "sine";
    whistleB.type = "sine";
    whistleA.frequency.setValueAtTime(2680, t);
    whistleB.frequency.setValueAtTime(2755, t);

    trill.type = "sine";
    trill.frequency.setValueAtTime(34, t);
    trillDepth.gain.setValueAtTime(68, t);
    trill.connect(trillDepth);
    trillDepth.connect(whistleA.frequency);
    trillDepth.connect(whistleB.frequency);

    whistleGain.gain.setValueAtTime(0.0001, t);
    whistleGain.gain.linearRampToValueAtTime(0.11, t + 0.015);
    whistleGain.gain.setValueAtTime(0.1, t + 0.21);
    whistleGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.29);

    whistleA.connect(whistleGain);
    whistleB.connect(whistleGain);
    whistleGain.connect(this.masterGain);

    whistleA.start(t);
    whistleB.start(t);
    trill.start(t);
    whistleA.stop(t + 0.31);
    whistleB.stop(t + 0.31);
    trill.stop(t + 0.31);

    // 2. Brassy arcade victory fanfare (C5 - E5 - G5 - C6)
    const chordStart = t + 0.19;
    const notes = [
      { hz: 523.25, delay: 0.0, dur: 0.13, gain: 0.11 },
      { hz: 659.25, delay: 0.09, dur: 0.13, gain: 0.11 },
      { hz: 783.99, delay: 0.18, dur: 0.16, gain: 0.11 },
    ];
    for (const note of notes) {
      this.playBrassTone(ctx, note.hz, chordStart + note.delay, note.dur, note.gain);
    }

    // Final triumphant sustained major-9th chord
    const finalAt = chordStart + 0.29;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    for (const hz of chord) {
      this.playBrassTone(ctx, hz, finalAt, 0.72, 0.075);
    }
  }

  destroy(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
    }
  }

  private playBrassTone(
    ctx: AudioContext,
    hz: number,
    startTime: number,
    duration: number,
    peak: number,
  ): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(hz, startTime);

    filter.type = "lowpass";
    filter.Q.setValueAtTime(1.8, startTime);
    filter.frequency.setValueAtTime(hz * 2.1, startTime);
    filter.frequency.exponentialRampToValueAtTime(hz * 4.8, startTime + 0.055);
    filter.frequency.exponentialRampToValueAtTime(hz * 2.2, startTime + duration);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.022);
    gain.gain.setValueAtTime(peak * 0.78, startTime + duration * 0.45);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      try {
        this.ctx = new AudioCtor();
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
        compressor.knee.setValueAtTime(16, this.ctx.currentTime);
        compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
        compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
        compressor.release.setValueAtTime(0.12, this.ctx.currentTime);

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime);
        this.masterGain.connect(compressor);
        compressor.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer) return this.noiseBuffer;
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // Slight pink/warm tilt so rope creak feels organic, not harsh hiss
      last = last * 0.35 + white * 0.65;
      data[i] = last;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private createPanner(ctx: AudioContext, pan: number): AudioNode {
    if (typeof ctx.createStereoPanner === "function") {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(pan, ctx.currentTime);
      return panner;
    }
    return ctx.createGain();
  }
}
