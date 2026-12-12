/**
 * Pure Web Audio API engine synthesizer (zero external audio files).
 * Smoothly modulates dual-oscillator pitch and lowpass resonance with speed.
 */
export class EngineAudioSynth {
  private ctx: AudioContext | null = null;
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  private enabled = false;

  public setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) {
      this.ensureStarted();
      if (this.ctx && this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      if (this.gain && this.ctx) {
        this.gain.gain.setTargetAtTime(0.055, this.ctx.currentTime, 0.08);
      }
    } else if (this.gain && this.ctx) {
      this.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
    }
  }

  public update(speedRatio: number): void {
    if (!this.enabled || !this.ctx || !this.osc1 || !this.osc2 || !this.filter) {
      return;
    }
    const s = Math.max(0, Math.min(1.2, Math.abs(speedRatio)));
    const now = this.ctx.currentTime;
    const baseFreq = 46 + s * 98;
    this.osc1.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.osc2.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.06);
    this.filter.frequency.setTargetAtTime(160 + s * 620, now, 0.08);
  }

  public dispose(): void {
    try {
      this.osc1?.stop();
      this.osc2?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore already-closed audio context
    }
    this.ctx = null;
    this.osc1 = null;
    this.osc2 = null;
    this.filter = null;
    this.gain = null;
    this.enabled = false;
  }

  private ensureStarted(): void {
    if (this.ctx || typeof window === "undefined") return;
    const AudioCtx = window.AudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = "sawtooth";
    osc1.frequency.value = 50;
    osc2.type = "triangle";
    osc2.frequency.value = 75;

    filter.type = "lowpass";
    filter.frequency.value = 200;
    filter.Q.value = 2.2;

    gain.gain.value = 0.0001;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc1.start();
    osc2.start();

    this.ctx = ctx;
    this.osc1 = osc1;
    this.osc2 = osc2;
    this.filter = filter;
    this.gain = gain;
  }
}
