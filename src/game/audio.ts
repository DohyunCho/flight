// Procedural engine audio using WebAudio (no assets needed).
export class EngineAudio {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private noiseSrc: AudioBufferSourceNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private noiseGain: GainNode | null = null;

  start(): void {
    if (this.ctx) return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();

    this.gain = this.ctx.createGain();
    this.gain.gain.value = 0.0;
    this.gain.connect(this.ctx.destination);

    // Low turbine hum
    this.osc1 = this.ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc1.frequency.value = 60;
    const o1Gain = this.ctx.createGain();
    o1Gain.gain.value = 0.06;
    this.osc1.connect(o1Gain).connect(this.gain);
    this.osc1.start();

    // Higher whine
    this.osc2 = this.ctx.createOscillator();
    this.osc2.type = 'triangle';
    this.osc2.frequency.value = 320;
    const o2Gain = this.ctx.createGain();
    o2Gain.gain.value = 0.025;
    this.osc2.connect(o2Gain).connect(this.gain);
    this.osc2.start();

    // Filtered noise = jet rush
    const bufSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    this.noiseSrc = this.ctx.createBufferSource();
    this.noiseSrc.buffer = buffer;
    this.noiseSrc.loop = true;
    this.noiseFilter = this.ctx.createBiquadFilter();
    this.noiseFilter.type = 'bandpass';
    this.noiseFilter.frequency.value = 400;
    this.noiseFilter.Q.value = 0.7;
    this.noiseGain = this.ctx.createGain();
    this.noiseGain.gain.value = 0.05;
    this.noiseSrc.connect(this.noiseFilter).connect(this.noiseGain).connect(this.gain);
    this.noiseSrc.start();
  }

  // throttle 0..1, speed m/s
  update(throttle: number, speed: number, alive: boolean): void {
    if (!this.ctx || !this.gain) return;
    const target = alive ? 0.25 + throttle * 0.5 : 0;
    this.gain.gain.linearRampToValueAtTime(target, this.ctx.currentTime + 0.1);
    if (this.osc1) this.osc1.frequency.linearRampToValueAtTime(50 + throttle * 70, this.ctx.currentTime + 0.1);
    if (this.osc2) this.osc2.frequency.linearRampToValueAtTime(240 + throttle * 500 + speed * 0.3, this.ctx.currentTime + 0.1);
    if (this.noiseFilter) this.noiseFilter.frequency.linearRampToValueAtTime(300 + throttle * 900 + speed, this.ctx.currentTime + 0.1);
    if (this.noiseGain) this.noiseGain.gain.linearRampToValueAtTime(0.03 + throttle * 0.09, this.ctx.currentTime + 0.1);
  }

  boom(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(30, t + 0.5);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.65);
  }

  launch(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(200, t);
    osc.frequency.exponentialRampToValueAtTime(900, t + 0.35);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.55);
  }
}