// Synthesized Web Audio sound effects for Monster Shooter (zero external audio files)

class ShooterAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public setMuted(m: boolean): void {
    this.muted = m;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playLaserShoot(isCrit: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Sci-fi laser pew
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isCrit ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(isCrit ? 1280 : 940, now);
    osc.frequency.exponentialRampToValueAtTime(isCrit ? 220 : 180, now + 0.14);

    gain.gain.setValueAtTime(isCrit ? 0.24 : 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);

    // 2. Monster impact explosion (delayed ~110ms for projectile travel)
    const impact = now + 0.11;
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(isCrit ? 210 : 155, impact);
    sub.frequency.exponentialRampToValueAtTime(34, impact + (isCrit ? 0.28 : 0.2));
    subGain.gain.setValueAtTime(isCrit ? 0.36 : 0.26, impact);
    subGain.gain.exponentialRampToValueAtTime(0.001, impact + (isCrit ? 0.3 : 0.22));
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(impact);
    sub.stop(impact + 0.32);

    // 3. Noise pop
    const dur = isCrit ? 0.16 : 0.1;
    const bufSize = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp((-i / bufSize) * 4.2);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(isCrit ? 1900 : 1400, impact);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(isCrit ? 0.22 : 0.14, impact);
    nGain.gain.exponentialRampToValueAtTime(0.001, impact + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(impact);
    noise.stop(impact + dur);

    // 4. Crit harmonic chime
    if (isCrit) {
      const chime = ctx.createOscillator();
      const cGain = ctx.createGain();
      chime.type = "sine";
      chime.frequency.setValueAtTime(784, impact);
      chime.frequency.exponentialRampToValueAtTime(1175, impact + 0.18);
      cGain.gain.setValueAtTime(0.14, impact);
      cGain.gain.exponentialRampToValueAtTime(0.001, impact + 0.22);
      chime.connect(cGain);
      cGain.connect(ctx.destination);
      chime.start(impact);
      chime.stop(impact + 0.24);
    }
  }

  public playPlayerHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.22);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playStageClear(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const t = now + i * 0.085;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  public playGameOver(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [330, 293.66, 246.94, 196].forEach((freq, i) => {
      const t = now + i * 0.14;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  }
}

export const shooterAudio = new ShooterAudioEngine();
