/**
 * AudioManager
 * Procedural Web Audio synth hooks so the base build needs no audio files:
 * engine hum (pitch follows speed), jump whoosh, landing thud, crash,
 * checkpoint chime, boost, finish jingle and a full victory fanfare. The AudioContext is created on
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

  // -------------------------------------------------------------------------
  // Victory fanfare: an original four-bar brass-and-drums piece written for
  // this game (it does not quote any film score). Synthesised live: detuned
  // sawtooth "brass" through an opening low-pass filter, a sine-thump bass
  // drum, a snare roll, a cymbal crash and a generated hall reverb.
  // -------------------------------------------------------------------------

  // -------------------------------------------------------------------------
  // Victory music from a file (e.g. a phase's `finale.music` mp3). Fetched
  // ahead of time with preloadTrack(); if the file is missing, still loading
  // or can't be decoded, victory() falls back to the synthesised fanfare.
  // -------------------------------------------------------------------------

  /** Start downloading a music file so it is ready at the finish. Safe to call repeatedly. */
  preloadTrack(url) {
    if (!url) return;
    this._tracks ??= new Map();
    if (this._tracks.has(url)) return;
    const entry = { bytes: null, buffer: null, failed: false };
    this._tracks.set(url, entry);
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then((bytes) => (entry.bytes = bytes))
      .catch((err) => {
        entry.failed = true;
        console.warn(`AudioManager: victory music "${url}" unavailable (${err.message}); using the built-in fanfare`);
      });
  }

  /**
   * Play the phase's victory music if it is ready, else the built-in fanfare.
   * `style` picks which built-in one: 'brass' (default) or 'sevillana'.
   */
  victory(url, style) {
    if (!this.ctx || this.muted) return;
    const entry = url ? this._tracks?.get(url) : null;
    if (!entry || entry.failed || (!entry.bytes && !entry.buffer)) {
      this.fanfare(style);
      return;
    }
    this.stopFanfare();
    const token = (this._victoryToken = Symbol('victory'));
    const play = (buffer) => {
      if (this._victoryToken !== token) return; // reset/menu happened meanwhile
      const bus = this.ctx.createGain();
      bus.gain.value = 1;
      bus.connect(this.master);
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(bus);
      src.start();
      src.onended = () => bus.disconnect();
      // A muted stand-in for the reverb send keeps stopFanfare() uniform.
      this._fanfareBus = { bus, wet: this.ctx.createGain(), src };
    };
    if (entry.buffer) {
      play(entry.buffer);
      return;
    }
    // decodeAudioData detaches the bytes, so decode a copy and cache the result.
    this.ctx
      .decodeAudioData(entry.bytes.slice(0))
      .then((buffer) => {
        entry.buffer = buffer;
        play(buffer);
      })
      .catch((err) => {
        entry.failed = true;
        console.warn(`AudioManager: could not decode "${url}" (${err?.message ?? err}); using the built-in fanfare`);
        if (this._victoryToken === token) this.fanfare(style);
      });
  }

  /** Play the victory fanfare (about 8 s). Calling again restarts it. */
  fanfare(style = 'brass') {
    if (!this.ctx || this.muted) return;
    if (style === 'sevillana') {
      this.sevillana();
      return;
    }
    this.stopFanfare();
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 0.9;
    bus.connect(this.master);
    const verb = ctx.createConvolver();
    verb.buffer = this._hallImpulse ??= this._makeImpulse(2.2);
    const wet = ctx.createGain();
    wet.gain.value = 0.28;
    bus.connect(verb).connect(wet).connect(this.master);
    this._fanfareBus = { bus, verb, wet };

    const beat = 60 / 126;
    const t0 = ctx.currentTime + 0.08;
    const at = (b) => t0 + b * beat;
    const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

    // Lead trumpet line: [startBeat, beats, midi]. C major, 4/4.
    const lead = [
      [0, 1, 72], [1, 0.5, 67], [1.5, 0.5, 72], [2, 2, 76], // C  G C  E
      [4, 1.5, 77], [5.5, 0.5, 76], [6, 1, 74], [7, 1, 79], // F. E D  G
      [8, 0.5, 76], [8.5, 0.5, 77], [9, 1, 79], [10, 1, 81], [11, 1, 83], // E F G A B
      [12, 4, 84], // C (held)
    ];
    for (const [b, d, m] of lead) this._brass(at(b), hz(m), d * beat, 0.16, bus);

    // Horn chords: short stabs on beats 1 and 3, held on the last bar.
    const chords = [
      [0, 1, [60, 64, 67]], [2, 1.5, [60, 64, 67]],
      [4, 1, [57, 60, 65]], [6, 1, [59, 62, 67]],
      [8, 1, [57, 60, 64]], [10, 1.5, [59, 62, 65, 67]],
      [12, 4, [55, 60, 64, 67]],
    ];
    for (const [b, d, notes] of chords) for (const m of notes) this._brass(at(b), hz(m), d * beat, 0.05, bus, 0.6);

    // Tuba / bass.
    for (const [b, d, m] of [[0, 1.5, 36], [2, 1.5, 36], [4, 1.5, 41], [6, 1.5, 43], [8, 1.5, 45], [10, 1.5, 43], [12, 4, 36]]) {
      this._brass(at(b), hz(m), d * beat, 0.12, bus, 0.35);
    }

    // Drums: bass drum on every beat, snare roll into the last bar, crash on the downbeat.
    for (let b = 0; b < 12; b++) this._kick(at(b), b % 2 ? 0.35 : 0.55, bus);
    for (let k = 0; k < 16; k++) this._snare(at(11 + k / 16), 0.05 + (k / 16) * 0.16, bus);
    this._kick(at(12), 0.9, bus);
    this._crash(at(12), bus);
    this._kick(at(15.5), 0.5, bus);
  }

  // -------------------------------------------------------------------------
  // Sevillana-style victory piece (Sevilla phase): an original tune written for
  // this game in the style of a sevillana, not a copy of any song. 3/4 time,
  // Andalusian cadence (Am - G - F - E) twice, strummed guitar, plucked lead,
  // palmas (hand claps) on every beat and castanet rolls into each bar,
  // ending on a rasgueado flourish and a ringing E chord. About 9 s.
  // -------------------------------------------------------------------------

  sevillana() {
    if (!this.ctx || this.muted) return;
    this.stopFanfare();
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 0.9;
    bus.connect(this.master);
    const verb = ctx.createConvolver();
    verb.buffer = this._roomImpulse ??= this._makeImpulse(1.2);
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    bus.connect(verb).connect(wet).connect(this.master);
    this._fanfareBus = { bus, verb, wet };

    const beat = 60 / 168;
    const t0 = ctx.currentTime + 0.08;
    const at = (b) => t0 + b * beat;
    const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
    const CH = {
      Am: [45, 52, 57, 60, 64],
      G: [43, 47, 50, 55, 59],
      F: [41, 48, 53, 57, 60],
      E: [40, 47, 52, 56, 59, 64],
    };
    const bars = ['Am', 'G', 'F', 'E', 'Am', 'G', 'F', 'E'];

    // Lead melody: [startBeat, beats, midi] (3 beats a bar).
    const lead = [
      [0, 1, 76], [1, 1, 81], [2, 0.5, 79], [2.5, 0.5, 77],
      [3, 1, 76], [4, 1, 74], [5, 1, 71],
      [6, 0.5, 72], [6.5, 0.5, 74], [7, 1, 76], [8, 1, 77],
      [9, 1.5, 76], [10.5, 0.5, 74], [11, 0.5, 72], [11.5, 0.5, 71],
      [12, 1, 69], [13, 1, 72], [14, 1, 76],
      [15, 1, 79], [16, 0.5, 77], [16.5, 0.5, 76], [17, 1, 74],
      [18, 1, 69], [19, 1, 72], [20, 0.5, 71], [20.5, 0.5, 69],
      [21, 1, 68], [22, 1, 71], [23, 1, 76],
      [24, 4, 80], // G#: the bright top of the final E chord
    ];
    for (const [b, d, m] of lead) {
      this._pluck(at(b), hz(m), d * beat + 0.25, 0.15, bus, 1.4);
      this._pluck(at(b), hz(m - 12), d * beat + 0.2, 0.05, bus, 0.8); // octave double
    }

    // Guitar: a strong down-strum on beat 1, lighter strums on 2 and 3.
    bars.forEach((name, i) => {
      for (let k = 0; k < 3; k++) {
        const up = k === 2;
        this._strum(at(i * 3 + k), CH[name], k === 0 ? 0.075 : 0.045, bus, up, beat * (k === 0 ? 1.1 : 0.8));
      }
      this._pluck(at(i * 3), hz(CH[name][0] - 12), beat * 2.5, 0.16, bus, 0.5); // bass on 1
    });
    // Final: rasgueado (fast four-finger roll) into a ringing E chord.
    for (let k = 0; k < 4; k++) this._strum(at(24 + k * 0.125), CH.E, 0.05 + k * 0.012, bus, k % 2 === 1, beat);
    this._strum(at(24.5), CH.E, 0.11, bus, false, beat * 5);
    this._pluck(at(24.5), hz(28), beat * 5, 0.18, bus, 0.5);

    // Palmas on every beat (accent on 1) and castanet rolls before each new bar.
    for (let b = 0; b < 24; b++) this._clap(at(b), b % 3 === 0 ? 0.42 : 0.24, bus);
    for (let bar = 0; bar < 8; bar++) {
      const s = bar * 3 + 2;
      for (const off of [0, 0.25, 0.5, 0.67, 0.83]) this._castanet(at(s + off), 0.22, bus);
    }
    this._clap(at(24.5), 0.6, bus);
    this._castanet(at(24.5), 0.35, bus);
    this._clap(at(26), 0.5, bus); // the last "¡olé!" clap
  }

  /** Plucked string: saw + triangle through a closing low-pass, fast exponential decay. */
  _pluck(t, freq, dur, vol, out, bright = 1) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(Math.min(freq * 10 * bright, 10000), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(freq * 1.5, 200), t + Math.min(dur, 0.6));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    f.connect(g).connect(out);
    for (const [type, cents] of [['sawtooth', -4], ['triangle', 5]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = cents;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  /** Strum a chord: strings a few ms apart, low to high (or high to low for an up-strum). */
  _strum(t, midis, vol, out, up = false, ring = 0.6) {
    const notes = up ? [...midis].reverse() : midis;
    notes.forEach((m, i) => this._pluck(t + i * 0.012, 440 * 2 ** ((m - 69) / 12), ring, vol, out, 0.9));
  }

  /** Hand clap: three tight noise bursts through a band-pass. */
  _clap(t, vol, out) {
    const ctx = this.ctx;
    for (const [d, v] of [[0, 0.7], [0.011, 0.85], [0.022, 1]]) {
      const src = ctx.createBufferSource();
      src.buffer = this._noiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1400;
      f.Q.value = 1.1;
      const g = ctx.createGain();
      const s = t + d;
      g.gain.setValueAtTime(vol * v, s);
      g.gain.exponentialRampToValueAtTime(0.001, s + (d === 0.022 ? 0.12 : 0.02));
      src.connect(f).connect(g).connect(out);
      src.start(s, Math.random() * 0.5);
      src.stop(s + 0.14);
    }
  }

  /** Castanet click: a very short, bright, resonant tick. */
  _castanet(t, vol, out) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 3600;
    f.Q.value = 6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.04);
  }

  /** Fade out a fanfare that is still ringing (e.g. on restart / menu). */
  stopFanfare() {
    this._victoryToken = null;
    const f = this._fanfareBus;
    if (!f || !this.ctx) return;
    const t = this.ctx.currentTime;
    for (const g of [f.bus, f.wet]) {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + 0.15);
    }
    setTimeout(() => {
      try {
        f.src?.stop();
      } catch {
        /* already ended */
      }
      f.bus.disconnect();
      f.wet.disconnect();
    }, 300);
    this._fanfareBus = null;
  }

  /** One brass note: two detuned saws, filter swell on the attack, vibrato on long notes. */
  _brass(t, freq, dur, vol, out, bright = 1) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 2;
    const peak = Math.min(freq * 9 * bright, 9000);
    f.frequency.setValueAtTime(freq * 1.2, t);
    f.frequency.linearRampToValueAtTime(peak, t + 0.05);
    f.frequency.setTargetAtTime(peak * 0.55, t + 0.05, 0.12);
    const end = t + Math.max(0.08, dur - 0.03);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.035);
    g.gain.setTargetAtTime(vol * 0.72, t + 0.04, 0.1);
    g.gain.setTargetAtTime(0.0001, end, 0.07);
    f.connect(g).connect(out);

    const oscs = [-7, 6].map((cents) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      o.detune.value = cents;
      o.connect(f);
      return o;
    });
    if (dur > 0.8) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 5.2;
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(14, t + 0.6);
      lfo.connect(depth);
      for (const o of oscs) depth.connect(o.detune);
      lfo.start(t);
      lfo.stop(end + 0.5);
    }
    for (const o of oscs) {
      o.start(t);
      o.stop(end + 0.5);
    }
  }

  _kick(t, vol, out) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.4);
  }

  _snare(t, vol, out) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 2200;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.1);
  }

  _crash(t, out) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 4500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.8);
    src.connect(f).connect(g).connect(out);
    src.start(t);
    src.stop(t + 2.9);
  }

  /** Stereo exponential-decay noise impulse for a cheap hall reverb. */
  _makeImpulse(seconds) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    }
    return buf;
  }
}
