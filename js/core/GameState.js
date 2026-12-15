/**
 * GameState
 * Finite state machine for the overall game flow plus per-run bookkeeping
 * (active checkpoint, wipeout counter, run timer). Other systems subscribe
 * with on('change' | 'checkpoint' | 'death' | 'reset', fn).
 */

export const STATES = Object.freeze({
  MENU: 'MENU',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  QUIZ: 'QUIZ', // checkpoint quiz challenge on screen; the world and run timer are frozen
  CELEBRATING: 'CELEBRATING', // finish crossed; a short victory scene plays before the results
  LEVEL_COMPLETE: 'LEVEL_COMPLETE',
  GAME_OVER: 'GAME_OVER',
});

// Allowed transitions: from -> [to]
const TRANSITIONS = {
  MENU: ['PLAYING'],
  PLAYING: ['PAUSED', 'QUIZ', 'CELEBRATING', 'LEVEL_COMPLETE', 'GAME_OVER', 'MENU'],
  CELEBRATING: ['LEVEL_COMPLETE', 'PLAYING', 'MENU'],
  QUIZ: ['PLAYING', 'MENU'],
  PAUSED: ['PLAYING', 'MENU'],
  LEVEL_COMPLETE: ['PLAYING', 'MENU'],
  GAME_OVER: ['PLAYING', 'MENU'],
};

export class GameState {
  constructor() {
    this.state = STATES.MENU;
    this.listeners = new Map();
    this.resetRun();
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event).delete(fn);
  }

  emit(event, payload) {
    const set = this.listeners.get(event);
    if (set) for (const fn of set) fn(payload);
  }

  is(state) {
    return this.state === state;
  }

  setState(next) {
    if (next === this.state) return true;
    if (!TRANSITIONS[this.state]?.includes(next)) {
      console.warn(`GameState: invalid transition ${this.state} -> ${next}`);
      return false;
    }
    const prev = this.state;
    this.state = next;
    this.emit('change', { prev, next });
    return true;
  }

  /** Reset everything tied to a single attempt at a phase. */
  resetRun(spawn = { x: 0, y: 2, z: 0 }, heading = 0) {
    this.deaths = 0;
    this.quizCorrect = 0; // checkpoint-quiz answers this run (see Scoring.js)
    this.quizWrong = 0;
    this.runTime = 0;
    this.spawnPoint = { position: { ...spawn }, heading };
    this.activeCheckpoint = this.spawnPoint;
    this.checkpointIndex = 0; // how many checkpoints reached so far (highest order)
    this.emit('reset', this);
  }

  /**
   * Activate a checkpoint. Checkpoints only move forward: re-touching an
   * earlier one does not rewind progress.
   */
  setCheckpoint(order, position, heading = 0) {
    if (order <= this.checkpointIndex) return false;
    this.checkpointIndex = order;
    this.activeCheckpoint = { position: { ...position }, heading };
    this.emit('checkpoint', { order, position });
    return true;
  }

  registerDeath(cause = 'unknown') {
    this.deaths += 1;
    this.emit('death', { cause, deaths: this.deaths });
  }

  tick(dt) {
    if (this.state === STATES.PLAYING) this.runTime += dt;
  }
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
