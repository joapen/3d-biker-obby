import { formatTime } from './GameState.js';

/**
 * Hud
 * Thin wrapper around the DOM overlay defined in index.html: HUD readouts,
 * toasts, speed lines and the menu / pause / complete / game-over screens.
 */
const ARC_LENGTH = 235.6; // must match .speedo-fill stroke-dasharray in styles.css

/** Metres -> "0.125 km" (three decimals = metre precision). */
export function formatKm(metres) {
  return `${(Math.max(0, metres) / 1000).toFixed(3)} km`;
}

function difficultyLabel(difficulty) {
  return difficulty ? difficulty.charAt(0).toUpperCase() + difficulty.slice(1) : '';
}

export class Hud {
  constructor() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      hud: $('hud'),
      phase: $('hud-phase'),
      time: $('hud-time'),
      checkpoint: $('hud-checkpoint'),
      nextLabel: $('hud-next-label'),
      nextDist: $('hud-next-dist'),
      difficulty: $('hud-difficulty'),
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
      worldPicker: $('world-picker'),
    };
    this._toastTimer = null;
    this._last = {};

    // Quiz points chip, built here (not in index.html) so an older cached page still works.
    const chip = document.createElement('div');
    chip.className = 'hud-chip hidden';
    chip.id = 'hud-quiz-chip';
    const label = document.createElement('span');
    label.className = 'hud-label';
    label.textContent = 'Quiz';
    this.el.quiz = document.createElement('span');
    this.el.quiz.id = 'hud-quiz';
    chip.append(label, ' ', this.el.quiz);
    this.el.quizChip = chip;
    document.querySelector('#hud .hud-top-right')?.append(chip);
  }

  showScreen(state) {
    for (const [key, node] of Object.entries(this.el.screens)) node.classList.toggle('hidden', key !== state);
    this.el.hud.classList.toggle('hidden', state === 'MENU');
  }

  setPhase(phase) {
    this.el.phase.textContent = `Phase ${phase.id} · ${phase.name}`;
    const d = this.el.difficulty;
    d.textContent = difficultyLabel(phase.difficulty);
    d.className = `difficulty-badge ${phase.difficulty ?? ''}`;
    d.classList.toggle('hidden', !phase.difficulty);
  }

  /**
   * Fill the start screen's world picker.
   * @param {{name: string, difficulty?: string, biome: string}[]} worlds
   * @param {(index: number) => void} onPick
   */
  buildWorldPicker(worlds, onPick) {
    const root = this.el.worldPicker;
    root.textContent = '';
    worlds.forEach((w, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'world-card';
      b.dataset.index = String(i);
      const title = document.createElement('strong');
      title.textContent = w.name;
      const badge = document.createElement('span');
      badge.className = `difficulty-badge ${w.difficulty ?? ''}`;
      badge.textContent = difficultyLabel(w.difficulty);
      const sub = document.createElement('small');
      sub.textContent = `Phase ${i + 1} · ${w.biome}`;
      const best = document.createElement('small');
      best.className = 'world-best';
      b.append(title, badge, sub, best);
      b.addEventListener('click', () => onPick(i));
      b.addEventListener('mouseup', () => b.blur());
      root.append(b);
    });
  }

  /** Show the saved best score on each world card. */
  setWorldBests(phases, progress) {
    phases.forEach((p, i) => {
      const el = this.el.worldPicker.children[i]?.querySelector('.world-best');
      if (!el) return;
      const best = progress.bestFor(p.id);
      el.textContent = best ? `Best ${best.score}` : '';
    });
  }

  setSelectedWorld(index) {
    for (const b of this.el.worldPicker.children) b.classList.toggle('selected', Number(b.dataset.index) === index);
  }

  /** Only touches the DOM when a value actually changed. */
  _set(key, node, value) {
    if (this._last[key] !== value) {
      this._last[key] = value;
      node.textContent = value;
    }
  }

  update({ speed, speedRatio, runTime, deaths, checkpoint, checkpointTotal, nextTarget, boosting, quizPoints = null }) {
    const showQuiz = quizPoints !== null;
    if (this._last.showQuiz !== showQuiz) {
      this._last.showQuiz = showQuiz;
      this.el.quizChip.classList.toggle('hidden', !showQuiz);
    }
    if (showQuiz) {
      this._set('quiz', this.el.quiz, quizPoints > 0 ? `+${quizPoints}` : quizPoints < 0 ? `−${-quizPoints}` : '0');
    }
    this._set('speed', this.el.speed, String(Math.round(Math.abs(speed) * 3.6)));
    this._set('time', this.el.time, formatTime(runTime));
    this._set('deaths', this.el.deaths, String(deaths));
    this._set('cp', this.el.checkpoint, `${checkpoint}/${checkpointTotal}`);
    if (nextTarget) {
      const label = nextTarget.kind === 'finish' ? 'Finish' : `Checkpoint ${nextTarget.order}`;
      this._set('nextLabel', this.el.nextLabel, label);
      this._set('nextDist', this.el.nextDist, formatKm(nextTarget.distance));
    }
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
    const diff = phase.difficulty ? ` · ${difficultyLabel(phase.difficulty)}` : '';
    this.el.completeName.textContent = `Phase ${phase.id} · ${phase.name}${diff}`;
    this.el.completeTime.textContent = formatTime(time);
    this.el.completeDeaths.textContent = String(deaths);
    this.el.btnNext.classList.toggle('hidden', !hasNext);
    this.el.completeNote.textContent = hasNext ? '' : 'More phases and biomes coming soon.';
  }
}
