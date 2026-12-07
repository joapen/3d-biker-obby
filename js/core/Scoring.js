/**
 * Scoring
 * Pure functions that turn a finished run into a phase score.
 *
 *   score = round((base + timeBonus + cleanBonus - wipeoutPenalty) * multiplier)
 *
 *   base            100 for finishing
 *   timeBonus       2 points per second under the phase's par time, max 100 (0 over par)
 *   wipeoutPenalty  10 per wipeout, max 80 (so any finish keeps at least 20 before the multiplier)
 *   cleanBonus      +25 when the run had no wipeouts
 *   multiplier      easy 1.0, medium 1.5, hard 2.0
 *
 * A player's total is the sum of their best score on each phase (see Leaderboard.js).
 */

export const SCORING = Object.freeze({
  base: 100,
  timeBonusPerSecond: 2,
  timeBonusMax: 100,
  wipeoutPenalty: 10,
  wipeoutPenaltyMax: 80,
  cleanBonus: 25,
});

export const DIFFICULTY_MULTIPLIER = Object.freeze({ easy: 1.0, medium: 1.5, hard: 2.0 });

/**
 * @param {{ time: number, deaths: number, parTime: number, difficulty?: string }} run
 * @returns {{ base: number, timeBonus: number, secondsUnderPar: number, cleanBonus: number,
 *             wipeoutPenalty: number, subtotal: number, multiplier: number, score: number }}
 */
export function scoreRun({ time, deaths, parTime, difficulty }) {
  const s = SCORING;
  const secondsUnderPar = Math.max(0, (parTime ?? 0) - time);
  const timeBonus = Math.min(s.timeBonusMax, secondsUnderPar * s.timeBonusPerSecond);
  const wipeoutPenalty = Math.min(s.wipeoutPenaltyMax, deaths * s.wipeoutPenalty);
  const cleanBonus = deaths === 0 ? s.cleanBonus : 0;
  const subtotal = s.base + timeBonus + cleanBonus - wipeoutPenalty;
  const multiplier = DIFFICULTY_MULTIPLIER[difficulty] ?? 1;
  return {
    base: s.base,
    timeBonus,
    secondsUnderPar,
    cleanBonus,
    wipeoutPenalty,
    subtotal,
    multiplier,
    score: Math.round(subtotal * multiplier),
  };
}
