import { scoreRun } from './Scoring.js';
import { formatTime } from './GameState.js';
import { cleanName } from './Leaderboard.js';

const DEFAULT_PLAYER = 'Rider';

/**
 * ScoreScreen
 * DOM side of scoring: the score breakdown on the phase-complete screen and
 * the leaderboard overlay (with "Change name"). Finished runs are saved
 * without asking for a name: the rider is the WordPress player when the host
 * sends a profile, otherwise the current local name, otherwise "Rider".
 */
export class ScoreScreen {
  /**
   * @param {import('./Leaderboard.js').Leaderboard} leaderboard
   * @param {{id: number, name: string}[]} phases  phase data, in PHASES order
   * @param {{ playerName?: () => string | null }} [opts]  name from the host (WordPress), if any
   */
  constructor(leaderboard, phases, { playerName = () => null } = {}) {
    this.board = leaderboard;
    this.playerName = playerName;
    this.phases = phases;
    const $ = (id) => document.getElementById(id);
    this.el = {
      score: $('complete-score'),
      breakdown: $('score-breakdown'),
      saved: $('score-saved'),
      lbScreen: $('leaderboard-screen'),
      lbTable: $('leaderboard-table'),
      lbEmpty: $('leaderboard-empty'),
      lbPlayer: $('leaderboard-player'),
      btnChangeName: $('btn-change-name'),
      renameForm: $('rename-form'),
      renameInput: $('rename-input'),
    };

    this.el.btnChangeName.addEventListener('click', () => this._openRename());
    this.el.renameForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!this.board.setPlayerName(this.el.renameInput.value)) return this.el.renameInput.focus();
      this.el.renameInput.blur();
      this.el.renameForm.classList.add('hidden');
      this.el.btnChangeName.classList.remove('hidden');
      this.renderLeaderboard();
    });
    document.getElementById('btn-leaderboard-close').addEventListener('click', () => this.closeLeaderboard());
  }

  get isLeaderboardOpen() {
    return !this.el.lbScreen.classList.contains('hidden');
  }

  /** Score a finished run, render the breakdown, and save it to the local leaderboard. */
  showResult({ phase, time, deaths, quizCorrect = 0, quizWrong = 0 }) {
    const result = scoreRun({ time, deaths, parTime: phase.parTime, difficulty: phase.difficulty, quizCorrect, quizWrong });
    this.el.score.textContent = String(result.score);
    this._renderBreakdown(result, phase, deaths, { quizCorrect, quizWrong });
    this.el.saved.classList.add('hidden');
    this._lastSave = null;

    this._ensurePlayer();
    this._save({ phaseId: phase.id, score: result.score, time, deaths });
    return result;
  }

  /** Pick the rider name without asking: WordPress profile, then the current local name, then "Rider". */
  _ensurePlayer() {
    let hostName = null;
    try {
      hostName = cleanName(this.playerName() ?? '') || null;
    } catch {
      hostName = null;
    }
    const name = hostName ?? this.board.currentPlayer ?? DEFAULT_PLAYER;
    if (name !== this.board.currentPlayer) this.board.setPlayerName(name);
  }

  _save(run) {
    const res = this.board.submit(run.phaseId, run);
    this._lastSave = res;
    this._showSavedLine(res);
  }

  _showSavedLine(res) {
    const el = this.el.saved;
    el.textContent = '';
    const name = this.board.currentPlayer;
    let msg = `Saved for ${name}.`;
    if (res) {
      if (res.previousBest === null) msg = `Saved for ${name}.`;
      else if (res.isBest) msg = `New best for ${name}! (was ${res.previousBest})`;
      else msg = `${name}'s best here is still ${res.previousBest}.`;
      msg += ` Total ${res.total} · rank #${res.rank}`;
    }
    el.append(msg);
    el.classList.remove('hidden');
  }

  _renderBreakdown(r, phase, deaths, { quizCorrect = 0, quizWrong = 0 } = {}) {
    const t = this.el.breakdown;
    t.textContent = '';
    const row = (label, value, cls = '') => {
      const tr = document.createElement('tr');
      if (cls === 'total') tr.className = 'total';
      const a = document.createElement('td');
      a.textContent = label;
      const b = document.createElement('td');
      b.textContent = value;
      if (cls && cls !== 'total') b.className = cls;
      tr.append(a, b);
      t.append(tr);
    };
    const par = phase.parTime ? formatTime(phase.parTime) : '—';
    row('Finish', `+${r.base}`);
    row(
      `Time bonus (par ${par})`,
      r.timeBonus > 0 ? `+${round1(r.timeBonus)}` : '0',
      r.timeBonus > 0 ? 'pos' : '',
    );
    if (r.cleanBonus) row('No wipeouts', `+${r.cleanBonus}`, 'pos');
    else row(`Wipeouts (${deaths} × 10, max 80)`, `−${r.wipeoutPenalty}`, 'neg');
    if (phase.checkpointQuiz) {
      row(`Quiz bonus (${quizCorrect} correct × 20)`, r.quizBonus > 0 ? `+${r.quizBonus}` : '0', r.quizBonus > 0 ? 'pos' : '');
      if (quizWrong > 0) row(`Quiz misses (${quizWrong} × 10, max 40)`, `−${r.quizPenalty}`, 'neg');
    }
    row(`Difficulty (${phase.difficulty ?? 'easy'})`, `× ${r.multiplier.toFixed(1)}`);
    row('Phase score', String(r.score), 'total');
  }

  openLeaderboard({ rename = false } = {}) {
    this.renderLeaderboard();
    this.el.lbScreen.classList.remove('hidden');
    if (rename) this._openRename();
    else {
      this.el.renameForm.classList.add('hidden');
      this.el.btnChangeName.classList.remove('hidden');
    }
  }

  closeLeaderboard() {
    this.el.lbScreen.classList.add('hidden');
    this.el.renameInput.blur();
    // A rename from the leaderboard should update the line under the score.
    if (!this.el.saved.classList.contains('hidden')) this._showSavedLine(this._lastSave);
  }

  _openRename() {
    this.el.btnChangeName.classList.add('hidden');
    this.el.renameForm.classList.remove('hidden');
    this.el.renameInput.value = this.board.currentPlayer ?? '';
    this.el.renameInput.focus();
    this.el.renameInput.select();
  }

  renderLeaderboard() {
    const rows = this.board.standings();
    const me = this.board.currentPlayer;
    const t = this.el.lbTable;
    t.textContent = '';
    this.el.lbEmpty.classList.toggle('hidden', rows.length > 0);
    t.classList.toggle('hidden', rows.length === 0);
    this.el.lbPlayer.textContent = me ? `Riding as ${me}.` : 'No rider name yet. Finish a world to get on the board.';
    this.el.btnChangeName.textContent = me ? 'Change name' : 'Set name';
    if (!rows.length) return;

    const head = document.createElement('tr');
    for (const h of ['#', 'Rider', ...this.phases.map((p) => p.name), 'Total']) {
      const th = document.createElement('th');
      th.textContent = h;
      head.append(th);
    }
    t.append(head);
    rows.slice(0, 10).forEach((r, i) => {
      const tr = document.createElement('tr');
      if (r.name === me) tr.className = 'me';
      const cells = [String(i + 1), r.name, ...this.phases.map((p) => (r.bests[p.id] ? String(r.bests[p.id].score) : '—')), String(r.total)];
      cells.forEach((c, j) => {
        const td = document.createElement('td');
        td.textContent = c;
        if (j === cells.length - 1) td.className = 'total';
        tr.append(td);
      });
      t.append(tr);
    });
  }
}

function round1(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
