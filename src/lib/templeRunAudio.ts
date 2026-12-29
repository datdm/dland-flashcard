// Lightweight Web Audio API sound effects for Temple Run Từ Vựng

class TempleRunAudio {
  private ctx: AudioContext | null = null;
  public muted = false;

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

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = "sine",
    volume = 0.12,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playSwitch() {
    this.playTone(260, 420, 0.07, "triangle", 0.08);
  }

  playJump() {
    this.playTone(220, 560, 0.15, "sine", 0.11);
  }

  playSlide() {
    this.playTone(320, 140, 0.14, "sawtooth", 0.06);
  }

  playCoin() {
    this.playTone(987, 1318, 0.09, "sine", 0.08);
  }

  playCorrect() {
    this.playTone(523.25, 523.25, 0.09, "triangle", 0.12, 0);
    this.playTone(659.25, 659.25, 0.09, "triangle", 0.12, 0.07);
    this.playTone(783.99, 1046.5, 0.18, "triangle", 0.14, 0.14);
  }

  playWrong() {
    this.playTone(210, 110, 0.22, "sawtooth", 0.13, 0);
    this.playTone(150, 85, 0.25, "square", 0.1, 0.09);
  }

  playGameOver() {
    this.playTone(392, 349, 0.18, "sawtooth", 0.11, 0);
    this.playTone(330, 261, 0.22, "sawtooth", 0.11, 0.16);
    this.playTone(246, 146, 0.42, "sawtooth", 0.12, 0.34);
  }
}

export const templeRunAudio = new TempleRunAudio();
