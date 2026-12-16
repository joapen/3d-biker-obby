import { QUESTIONS } from './questions.js';
import { SEVILLA_QUESTIONS } from './questions_sevilla.js';

/**
 * Question banks by key. A phase picks one with `quizBank: 'sevilla'`;
 * phases without it use the general bank. Add a bank here to theme a phase.
 */
export const QUESTION_BANKS = {
  general: QUESTIONS,
  sevilla: SEVILLA_QUESTIONS,
};

export function questionBank(key) {
  return QUESTION_BANKS[key] ?? QUESTIONS;
}
