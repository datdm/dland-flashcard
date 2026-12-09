import { BattleSkillType } from "@/types/battle";

class CombatAudioEngine {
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
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playNoiseBurst(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    filterFreq: number,
    gainPeak: number
  ): void {
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp((-i / bufferSize) * 4.5);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(filterFreq, startTime);
    filter.Q.setValueAtTime(1.2, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    noise.start(startTime);
    noise.stop(startTime + duration);
  }

  public playSkillHit(skill: BattleSkillType, isCrit: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const isKick =
      skill === "front_kick" ||
      skill === "roundhouse_kick" ||
      skill === "dragon_kick";

    // 1. Whoosh before impact
    this.playNoiseBurst(ctx, now, 0.12, isKick ? 900 : 1400, 0.14);

    // 2. Impact bass thump (delayed slightly to match dash strike frame)
    const impactTime = now + 0.14;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = isKick ? "triangle" : "sine";
    const startFreq = skill === "dragon_kick" ? 210 : isKick ? 165 : 140;
    osc.frequency.setValueAtTime(startFreq, impactTime);
    osc.frequency.exponentialRampToValueAtTime(38, impactTime + (isCrit ? 0.24 : 0.16));

    gain.gain.setValueAtTime(isCrit ? 0.42 : 0.3, impactTime);
    gain.gain.exponentialRampToValueAtTime(0.001, impactTime + (isCrit ? 0.26 : 0.18));

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(impactTime);
    osc.stop(impactTime + 0.28);

    // 3. Sharp strike crack
    this.playNoiseBurst(
      ctx,
      impactTime,
      isCrit ? 0.18 : 0.1,
      isKick ? 1800 : 2400,
      isCrit ? 0.3 : 0.2
    );

    // 4. Critical harmonic ring
    if (isCrit) {
      const ring = ctx.createOscillator();
      const ringGain = ctx.createGain();
      ring.type = "sine";
      ring.frequency.setValueAtTime(660, impactTime);
      ring.frequency.exponentialRampToValueAtTime(990, impactTime + 0.18);
      ringGain.gain.setValueAtTime(0.14, impactTime);
      ringGain.gain.exponentialRampToValueAtTime(0.001, impactTime + 0.22);
      ring.connect(ringGain);
      ringGain.connect(ctx.destination);
      ring.start(impactTime);
      ring.stop(impactTime + 0.24);
    }
  }

  public playMiss(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.14);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playStartGong(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = [220, 330, 445, 587];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(idx === 0 ? 0.22 : 0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.95);
    });
  }

  public playKO(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Heavy sub drop + dramatic bell
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(30, now + 0.55);
    subGain.gain.setValueAtTime(0.45, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.62);

    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const t = now + 0.12 + i * 0.09;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  }
}

export const combatAudio = new CombatAudioEngine();
