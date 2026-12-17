/**
 * Progress
 * The player's progress (best score per world, completed and unlocked worlds)
 * and the bridge to the WordPress plugin's SDK (assets/js/bo-sdk.js, exposed as
 * window.BikerObby).
 *
 * - Inside the plugin's iframe page with the SDK loaded, progress is loaded with
 *   BikerObby.loadData() / onData() and saved with BikerObby.saveData(), and
 *   every finished phase is sent with BikerObby.reportRun().
 * - Without the SDK, or when the game is not embedded in an iframe, progress
 *   lives in localStorage only and nothing is reported.
 * - A copy is always kept in localStorage, so a slow or failed SDK never loses
 *   a run. The SDK is looked up at call time, because its script can arrive
 *   after this module (see the fallback loader in index.html).
 *
 * Saved shape (localStorage key STORAGE_KEY, and the object sent to saveData):
 *   { game: 'biker-obby', version: 1,
 *     bests: { [phaseId]: { score, time, deaths, at } },
 *     completed: [phaseId], unlocked: [phaseId], totalScore, updatedAt }
 */

const STORAGE_KEY = 'bikerObby.progress.v1';
const LOAD_TIMEOUT_MS = 4000; // how long to wait for the host's bo:data before using local progress
const SDK_WAIT_MS = 2500; // how long to wait for the SDK script itself to arrive

export class Progress {
  /**
   * @param {{id: number}[]} phases  phase data, in PHASES order (unlock order)
   */
  constructor(phases, { storage = safeStorage(), win = window } = {}) {
    this.phases = phases;
    this.storage = storage;
    this.win = win;
    this.data = normalize(this._readLocal(), phases);
    this.source = 'local'; // 'local' | 'wordpress' once the host answered
    this._listeners = [];
  }

  /** True when the game runs inside another page (the plugin's iframe). */
  get embedded() {
    try {
      return this.win.parent && this.win.parent !== this.win;
    } catch {
      return true; // cross-origin parent access threw: we are framed
    }
  }

  /** The SDK object, or null if it is missing or broken. */
  get sdk() {
    const s = this.win.BikerObby;
    return s && typeof s.reportRun === 'function' && typeof s.saveData === 'function' ? s : null;
  }

  /** True when runs and progress go to WordPress. */
  get connected() {
    return !!(this.embedded && this.sdk);
  }

  /** The WordPress player's name from the host's profile, or null. */
  get playerName() {
    const p = this.profile;
    if (!p || typeof p !== 'object') return null;
    const name = p.displayName ?? p.display_name ?? p.name ?? p.username ?? p.user_login ?? null;
    return typeof name === 'string' && name.trim() ? name.trim() : null;
  }

  onChange(fn) {
    this._listeners.push(fn);
  }

  bestFor(phaseId) {
    return this.data.bests[phaseId] ?? null;
  }

  isUnlocked(phaseId) {
    return this.data.unlocked.includes(phaseId);
  }

  /**
   * Load progress from WordPress when embedded, merging it with the local copy
   * (best score per world wins). Resolves with the progress either way; never rejects.
   */
  async load() {
    if (!this.embedded) return this.data;
    const sdk = await this._waitForSdk();
    if (!sdk || typeof sdk.loadData !== 'function' || typeof sdk.onData !== 'function') return this.data;

    const remote = await new Promise((resolve) => {
      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(v);
      };
      const timer = setTimeout(() => finish(null), LOAD_TIMEOUT_MS);
      try {
        sdk.onData((msg) => finish(msg ?? {}));
        sdk.loadData();
      } catch (e) {
        console.warn('[BikerObby] loadData failed, using local progress', e);
        finish(null);
      }
    });
    if (!remote) return this.data;

    this.source = 'wordpress';
    this.profile = remote.profile ?? null;
    const before = JSON.stringify(this.data);
    this.data = merge(this.data, normalize(remote.data, this.phases), this.phases);
    this._writeLocal();
    // Push the merged copy back if this device had something WordPress lacked.
    if (JSON.stringify(normalize(remote.data, this.phases).bests) !== JSON.stringify(this.data.bests)) this._saveRemote();
    if (JSON.stringify(this.data) !== before) this._emit();
    return this.data;
  }

  /**
   * Record a finished phase: report it to WordPress and save progress.
   * @param {{ phase: {id: number, name: string, biome: string, difficulty?: string, parTime?: number},
   *           score: number, time: number, deaths: number, distanceKm?: number }} run
   * @returns {{ isBest: boolean, previousBest: number | null }}
   */
  recordFinish({ phase, score, time, deaths, distanceKm = 0, quizCorrect, quizWrong, controls }) {
    this.reportRun({ phase, score, time, deaths, distanceKm, quizCorrect, quizWrong, controls });

    const prev = this.data.bests[phase.id] ?? null;
    const isBest = !prev || score > prev.score;
    if (isBest) this.data.bests[phase.id] = { score, time: round2(time), deaths, at: Date.now() };
    if (!this.data.completed.includes(phase.id)) this.data.completed.push(phase.id);
    this.data = normalize(this.data, this.phases);
    this.save();
    this._emit();
    return { isBest, previousBest: prev ? prev.score : null };
  }

  /**
   * Send one finished run to the plugin, in the SDK's documented format:
   *   BikerObby.reportRun({ distanceKm, score, durationSeconds, world, meta: { wipeouts } })
   * No-op outside the plugin's iframe. The payload is logged to the console
   * ("[BikerObby] reportRun") and kept on this.lastReport so it can be checked live.
   */
  reportRun({ phase, score, time, deaths, distanceKm = 0, quizCorrect, quizWrong, controls }) {
    const finalScore = Math.max(0, Math.round(Number(score) || 0));
    const payload = {
      distanceKm: round2(distanceKm, 3),
      score: finalScore,
      durationSeconds: round2(time),
      world: phase.name,
      meta: {
        wipeouts: deaths,
        score: finalScore,
        phaseId: phase.id,
        biome: phase.biome,
        difficulty: phase.difficulty ?? null,
        parTime: phase.parTime ?? null,
        ...(controls ? { controls } : {}), // 'touch' | 'keyboard', to tell phone runs apart on the board
        ...(phase.checkpointQuiz ? { quizCorrect: quizCorrect ?? 0, quizWrong: quizWrong ?? 0 } : {}),
      },
    };
    this.lastReport = { payload, sent: false };
    if (!this.connected) {
      console.info('[BikerObby] reportRun skipped (not in the plugin iframe or no SDK)', payload);
      return false;
    }
    try {
      this.sdk.reportRun(payload);
      this.lastReport.sent = true;
      console.info('[BikerObby] reportRun', payload);
      return true;
    } catch (e) {
      console.warn('[BikerObby] reportRun failed', e);
      return false;
    }
  }

  save() {
    this._writeLocal();
    this._saveRemote();
  }

  _saveRemote() {
    if (!this.connected) return;
    try {
      this.sdk.saveData(this.data);
    } catch (e) {
      console.warn('[BikerObby] saveData failed', e);
    }
  }

  _waitForSdk() {
    if (this.sdk) return Promise.resolve(this.sdk);
    return new Promise((resolve) => {
      const start = performance.now();
      const id = setInterval(() => {
        if (this.sdk || performance.now() - start > SDK_WAIT_MS) {
          clearInterval(id);
          resolve(this.sdk);
        }
      }, 100);
    });
  }

  _emit() {
    for (const fn of this._listeners) {
      try {
        fn(this.data);
      } catch (e) {
        console.error(e);
      }
    }
  }

  _readLocal() {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  _writeLocal() {
    try {
      this.data.updatedAt = Date.now();
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Storage full or blocked: keep working in memory.
    }
  }
}

/** Coerce anything (old saves, host data, null) into the progress shape. */
export function normalize(raw, phases) {
  const ids = phases.map((p) => p.id);
  const src = raw && typeof raw === 'object' ? raw : {};
  const bests = {};
  if (src.bests && typeof src.bests === 'object') {
    for (const [k, rec] of Object.entries(src.bests)) {
      const id = Number(k);
      const score = Number(rec?.score);
      if (!ids.includes(id) || !Number.isFinite(score)) continue;
      bests[id] = {
        score,
        time: Number(rec.time) || 0,
        deaths: Number(rec.deaths) || 0,
        at: Number(rec.at) || 0,
      };
    }
  }
  const completed = ids.filter(
    (id) => bests[id] || (Array.isArray(src.completed) && src.completed.map(Number).includes(id)),
  );
  // A world is unlocked when it is the first one, was unlocked before, or the one before it was completed.
  const unlocked = ids.filter(
    (id, i) =>
      i === 0 ||
      completed.includes(id) ||
      completed.includes(ids[i - 1]) ||
      (Array.isArray(src.unlocked) && src.unlocked.map(Number).includes(id)),
  );
  const totalScore = Object.values(bests).reduce((s, r) => s + r.score, 0);
  return { game: 'biker-obby', version: 1, bests, completed, unlocked, totalScore, updatedAt: Number(src.updatedAt) || 0 };
}

/** Union of two progress objects, keeping the higher score per world. */
export function merge(a, b, phases) {
  const bests = { ...a.bests };
  for (const [id, rec] of Object.entries(b.bests)) {
    if (!bests[id] || rec.score > bests[id].score) bests[id] = rec;
  }
  return normalize(
    {
      bests,
      completed: [...a.completed, ...b.completed],
      unlocked: [...a.unlocked, ...b.unlocked],
      updatedAt: Math.max(a.updatedAt, b.updatedAt),
    },
    phases,
  );
}

function round2(n, digits = 2) {
  const f = 10 ** digits;
  return Math.round((Number(n) || 0) * f) / f;
}

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
