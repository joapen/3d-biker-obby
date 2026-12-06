/**
 * AudioManager
 * Procedural Web Audio synth hooks so the base build needs no audio files:
 * engine hum (pitch follows speed), jump whoosh, landing thud, crash,
 * checkpoint chime, boost and finish fanfare. The AudioContext is created on
 * the first user gesture (browsers block autoplay before that).
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engine = null;
    this.muted = false;
  }

  /** Call from a click/keypress handler. Safe to call repeatedly. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.35;
    this.master.connect(this.ctx.destination);
    this._noiseBuffer = this._makeNoise();
    this._startEngine();
  }

  _makeNoise() {
    const len = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  _startEngine() {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const osc2 = ctx.createOscillator();
    osc2.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 400;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start();
    osc2.start();
    this.engine = { osc, osc2, filter, gain };
  }

  /** Update engine pitch/volume. ratio ~0..1.3, active = playing and alive. */
  setEngine(ratio, throttle, active) {
    if (!this.engine) return;
    const t = this.ctx.currentTime;
    const base = 45 + ratio * 110 + (throttle > 0 ? 12 : 0);
    this.engine.osc.frequency.setTargetAtTime(base, t, 0.05);
    this.engine.osc2.frequency.setTargetAtTime(base * 0.5, t, 0.05);
    this.engine.filter.frequency.setTargetAtTime(300 + ratio * 1400, t, 0.08);
    const vol = active && !this.muted ? 0.08 + ratio * 0.08 + (throttle > 0 ? 0.03 : 0) : 0;
    this.engine.gain.gain.setTargetAtTime(vol, t, 0.08);
  }

  _tone({ freq = 440, type = 'sine', dur = 0.2, vol = 0.3, slideTo = null, delay = 0 }) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  _noise({ dur = 0.3, vol = 0.4, filterType = 'lowpass', freq = 800, freqTo = null }) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(freq, t);
    if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  jump() {
    this._noise({ dur: 0.25, vol: 0.25, filterType: 'bandpass', freq: 600, freqTo: 2400 });
    this._tone({ freq: 220, slideTo: 440, dur: 0.15, vol: 0.08, type: 'triangle' });
  }

  land(impact = 0.5) {
    this._noise({ dur: 0.18, vol: 0.15 + impact * 0.35, freq: 300, freqTo: 80 });
  }

  crash() {
    this._noise({ dur: 0.6, vol: 0.6, freq: 1200, freqTo: 60 });
    this._tone({ freq: 140, slideTo: 40, dur: 0.5, vol: 0.25, type: 'square' });
  }

  checkpoint() {
    this._tone({ freq: 784, dur: 0.18, vol: 0.2 });
    this._tone({ freq: 1175, dur: 0.35, vol: 0.2, delay: 0.1 });
  }

  boost() {
    this._tone({ freq: 300, slideTo: 1200, dur: 0.4, vol: 0.15, type: 'sawtooth' });
  }

  finish() {
    [523, 659, 784, 1047].forEach((f, i) => this._tone({ freq: f, dur: 0.35, vol: 0.2, delay: i * 0.12, type: 'triangle' }));
  }
}
