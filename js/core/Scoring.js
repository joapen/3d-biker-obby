/**
 * Scoring
 * Pure functions that turn a finished run into a phase score.
 *
 *   score = round(max(minSubtotal, base + timeBonus + cleanBonus - wipeoutPenalty
 *                     + quizBonus - quizPenalty) * multiplier)
 *
 *   base            100 for finishing
 *   timeBonus       2 points per second under the phase's par time, max 100 (0 over par)
 *   wipeoutPenalty  10 per wipeout, max 80 (so any finish keeps at least 20 before the multiplier)
 *   cleanBonus      +25 when the run had no wipeouts
 *   quizBonus       +20 per correct checkpoint-quiz answer (phases with checkpointQuiz)
 *   quizPenalty     10 per wrong quiz answer, max 40 per run
 *   minSubtotal     20: a finished run never scores below this before the multiplier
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
  quizBonusPerCorrect: 20,
  quizPenaltyPerWrong: 10,
  quizPenaltyMax: 40,
  minSubtotal: 20,
});

export const DIFFICULTY_MULTIPLIER = Object.freeze({ easy: 1.0, medium: 1.5, hard: 2.0 });

/**
 * @param {{ time: number, deaths: number, parTime: number, difficulty?: string,
 *           quizCorrect?: number, quizWrong?: number }} run
 * @returns {{ base: number, timeBonus: number, secondsUnderPar: number, cleanBonus: number,
 *             wipeoutPenalty: number, quizBonus: number, quizPenalty: number,
 *             subtotal: number, multiplier: number, score: number }}
 */
export function scoreRun({ time, deaths, parTime, difficulty, quizCorrect = 0, quizWrong = 0 }) {
  const s = SCORING;
  const secondsUnderPar = Math.max(0, (parTime ?? 0) - time);
  const timeBonus = Math.min(s.timeBonusMax, secondsUnderPar * s.timeBonusPerSecond);
  const wipeoutPenalty = Math.min(s.wipeoutPenaltyMax, deaths * s.wipeoutPenalty);
  const cleanBonus = deaths === 0 ? s.cleanBonus : 0;
  const quizBonus = quizCorrect * s.quizBonusPerCorrect;
  const quizPenalty = Math.min(s.quizPenaltyMax, quizWrong * s.quizPenaltyPerWrong);
  const subtotal = Math.max(s.minSubtotal, s.base + timeBonus + cleanBonus - wipeoutPenalty + quizBonus - quizPenalty);
  const multiplier = DIFFICULTY_MULTIPLIER[difficulty] ?? 1;
  return {
    base: s.base,
    timeBonus,
    secondsUnderPar,
    cleanBonus,
    wipeoutPenalty,
    quizBonus,
    quizPenalty,
    subtotal,
    multiplier,
    score: Math.round(subtotal * multiplier),
  };
}

/**
 * Points one quiz answer is worth right now, after the difficulty multiplier
 * (for the toast / feedback line). A wrong answer is worth 0 once the run's
 * quiz penalty has hit its cap.
 * @param {boolean} correct
 * @param {number} wrongSoFar  wrong answers before this one
 */
export function quizAnswerPoints(correct, wrongSoFar, difficulty) {
  const s = SCORING;
  const m = DIFFICULTY_MULTIPLIER[difficulty] ?? 1;
  if (correct) return Math.round(s.quizBonusPerCorrect * m);
  const before = Math.min(s.quizPenaltyMax, wrongSoFar * s.quizPenaltyPerWrong);
  const after = Math.min(s.quizPenaltyMax, (wrongSoFar + 1) * s.quizPenaltyPerWrong);
  return -Math.round((after - before) * m);
}

/** Running quiz points for the HUD (bonus minus capped penalty, after the multiplier). */
export function quizRunPoints(quizCorrect, quizWrong, difficulty) {
  const s = SCORING;
  const m = DIFFICULTY_MULTIPLIER[difficulty] ?? 1;
  const pts = quizCorrect * s.quizBonusPerCorrect - Math.min(s.quizPenaltyMax, quizWrong * s.quizPenaltyPerWrong);
  return Math.round(pts * m);
}
