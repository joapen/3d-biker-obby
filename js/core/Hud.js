import { formatTime } from './GameState.js';

/**
 * Hud
 * Thin wrapper around the DOM overlay defined in index.html: HUD readouts,
 * toasts, speed lines and the menu / pause / complete / game-over screens.
 */
const ARC_LENGTH = 235.6; // must match .speedo-fill stroke-dasharray in styles.css

export class Hud {
  constructor() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      hud: $('hud'),
      phase: $('hud-phase'),
      time: $('hud-time'),
      checkpoint: $('hud-checkpoint'),
      deaths: $('hud-deaths'),
      speed: $('hud-speed'),
      speedoFill: $('speedo-fill'),
      speedLines: $('speed-lines'),
      toast: $('toast'),
      screens: {
        MENU: $('menu-screen'),
        PAUSED: $('pause-screen'),
        LEVEL_COMPLETE: $('complete-screen'),
        GAME_OVER: $('gameover-screen'),
      },
      completeName: $('complete-phase-name'),
      completeTime: $('complete-time'),
      completeDeaths: $('complete-deaths'),
      completeNote: $('complete-note'),
      btnNext: $('btn-next'),
    };
    this._toastTimer = null;
    this._last = {};
  }

  showScreen(state) {
    for (const [key, node] of Object.entries(this.el.screens)) node.classList.toggle('hidden', key !== state);
    this.el.hud.classList.toggle('hidden', state === 'MENU');
  }

  setPhase(phase) {
    this.el.phase.textContent = `Phase ${phase.id} · ${phase.name}`;
  }

  /** Only touches the DOM when a value actually changed. */
  _set(key, node, value) {
    if (this._last[key] !== value) {
      this._last[key] = value;
      node.textContent = value;
    }
  }

  update({ speed, speedRatio, runTime, deaths, checkpoint, checkpointTotal, boosting }) {
    this._set('speed', this.el.speed, String(Math.round(Math.abs(speed) * 3.6)));
    this._set('time', this.el.time, formatTime(runTime));
    this._set('deaths', this.el.deaths, String(deaths));
    this._set('cp', this.el.checkpoint, `${checkpoint}/${checkpointTotal}`);
    const fill = Math.min(1, speedRatio);
    this.el.speedoFill.style.strokeDashoffset = String(ARC_LENGTH * (1 - fill));
    this.el.speedoFill.classList.toggle('boost', !!boosting);
    this.el.speedLines.style.opacity = String(Math.max(0, (speedRatio - 0.6) * 1.6).toFixed(2));
  }

  toast(text, variant = '', duration = 1200) {
    const t = this.el.toast;
    t.textContent = text;
    t.className = `toast show ${variant}`;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => (t.className = 'toast'), duration);
  }

  showComplete({ phase, time, deaths, hasNext }) {
    this.el.completeName.textContent = `Phase ${phase.id} · ${phase.name}`;
    this.el.completeTime.textContent = formatTime(time);
    this.el.completeDeaths.textContent = String(deaths);
    this.el.btnNext.classList.toggle('hidden', !hasNext);
    this.el.completeNote.textContent = hasNext ? '' : 'More phases and biomes coming soon.';
  }
}
