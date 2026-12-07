/**
 * Leaderboard
 * Local (per-browser) leaderboard kept in localStorage. Stores each player's
 * best score per phase; a player's total is the sum of those bests, so
 * playing a new phase always adds to it and a replay can only raise it.
 *
 * Stored shape (key STORAGE_KEY):
 *   { version: 1, currentPlayer: 'Ana' | null,
 *     players: { [name]: { bests: { [phaseId]: { score, time, deaths, at } } } } }
 */

const STORAGE_KEY = 'bikerObby.leaderboard.v1';
export const MAX_NAME_LENGTH = 16;

export function cleanName(name) {
  return String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
}

export class Leaderboard {
  constructor(storage = safeStorage()) {
    this.storage = storage;
    this.data = this._load();
  }

  get currentPlayer() {
    return this.data.currentPlayer;
  }

  /**
   * Set the player's name. If a player is already current, their record is
   * renamed (merged into an existing record with that name, keeping the best
   * score per phase). Returns the cleaned name, or null if it was empty.
   */
  setPlayerName(name) {
    const next = cleanName(name);
    if (!next) return null;
    const prev = this.data.currentPlayer;
    if (prev && prev !== next && this.data.players[prev]) {
      const moved = this.data.players[prev];
      delete this.data.players[prev];
      const target = this._player(next);
      for (const [phaseId, rec] of Object.entries(moved.bests)) {
        if (!target.bests[phaseId] || rec.score > target.bests[phaseId].score) target.bests[phaseId] = rec;
      }
    }
    this._player(next);
    this.data.currentPlayer = next;
    this._save();
    return next;
  }

  /**
   * Record a finished run for the current player.
   * @returns {{ isBest: boolean, previousBest: number | null, total: number, rank: number }}
   */
  submit(phaseId, { score, time, deaths }) {
    const name = this.data.currentPlayer;
    if (!name) throw new Error('Leaderboard: set a player name before submitting');
    const player = this._player(name);
    const prev = player.bests[phaseId] ?? null;
    const isBest = !prev || score > prev.score;
    if (isBest) player.bests[phaseId] = { score, time, deaths, at: Date.now() };
    this._save();
    return { isBest, previousBest: prev ? prev.score : null, total: this.totalFor(name), rank: this.rankOf(name) };
  }

  bestFor(name, phaseId) {
    return this.data.players[name]?.bests[phaseId] ?? null;
  }

  totalFor(name) {
    const p = this.data.players[name];
    return p ? Object.values(p.bests).reduce((sum, r) => sum + r.score, 0) : 0;
  }

  /** Players sorted by total, highest first. */
  standings() {
    return Object.entries(this.data.players)
      .map(([name, p]) => ({ name, total: this.totalFor(name), bests: p.bests }))
      .filter((row) => Object.keys(row.bests).length > 0)
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }

  rankOf(name) {
    const i = this.standings().findIndex((r) => r.name === name);
    return i < 0 ? null : i + 1;
  }

  _player(name) {
    return (this.data.players[name] ??= { bests: {} });
  }

  _load() {
    const empty = { version: 1, currentPlayer: null, players: {} };
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      if (!raw) return empty;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.players !== 'object') return empty;
      return { ...empty, ...parsed };
    } catch {
      return empty;
    }
  }

  _save() {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Storage full or blocked (private mode): keep working in memory.
    }
  }
}

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
