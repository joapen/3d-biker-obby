/**
 * Voice
 * Spoken wipeout lines using the browser's built-in speech (speechSynthesis),
 * so no audio files are needed. Lines are Spanish, spoken with a Spanish voice
 * (es-ES preferred, any es-* otherwise). A new line cancels one still speaking.
 * Browsers without speechSynthesis simply stay silent.
 */
export const WIPEOUT_LINES = {
  fall: 'que te caes ,pollo asaoo',
  lava: 'Pollo asaoo!',
  spikes: 'pincha eee, pollo!',
  sweeper: 'te pillaron pollo',
  red_light: 'Donde vas pollo asao',
  reset: 'te volviste a la salida pollo',
  // Sevilla
  football: 'gol en propia puerta, pollo',
  barrier: 'contra la valla, pollo asao',
  bollard: 'que te comes el pivote, pollo',
  carriage: 'cuidao con el caballo, pollo',
};

export class Voice {
  constructor({ lang = 'es-ES' } = {}) {
    this.synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    this.lang = lang;
    this.voice = null;
    this.muted = false;
    if (!this.synth) return;
    this._pickVoice();
    // Chrome loads its voice list asynchronously.
    this.synth.addEventListener?.('voiceschanged', () => this._pickVoice());
  }

  _pickVoice() {
    const voices = this.synth.getVoices();
    const norm = (l) => (l || '').replace('_', '-').toLowerCase();
    const want = this.lang.toLowerCase();
    this.voice =
      voices.find((v) => norm(v.lang) === want && v.localService) ||
      voices.find((v) => norm(v.lang) === want) ||
      voices.find((v) => norm(v.lang).startsWith('es')) ||
      null;
  }

  /** Speak a line, cutting off whatever is still being said. */
  say(text) {
    if (!this.synth || this.muted || !text) return;
    this.synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = this.voice?.lang || this.lang;
    if (this.voice) u.voice = this.voice;
    u.rate = 1.05;
    u.pitch = 1.1;
    this.synth.speak(u);
  }

  /** Speak the line for a wipeout cause (see WIPEOUT_LINES). */
  wipeout(cause) {
    this.say(WIPEOUT_LINES[cause]);
  }

  stop() {
    this.synth?.cancel();
  }
}
