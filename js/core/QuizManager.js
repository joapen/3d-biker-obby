import { QUESTIONS } from '../quiz/questions.js';

/**
 * QuizManager
 * Multiple-choice challenge shown when the rider reaches a checkpoint (only in
 * phases that set `checkpointQuiz: true`). Layout: the question sits at the
 * bottom of the screen with the three answers above it.
 *
 *  - Answers are shuffled every time a question is shown.
 *  - A question is never repeated within a run (resetRun() clears the history);
 *    if the whole bank is used up, it starts over.
 *  - Correct answer -> onCorrect() and the overlay closes.
 *  - Wrong answer   -> the picked button flashes red and a different question
 *    is shown.
 *
 * Answer with a click/tap or the 1 / 2 / 3 keys.
 */
const WRONG_FLASH_MS = 900;
const RIGHT_FLASH_MS = 600;

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * The quiz overlay normally lives in index.html. If the page is an older copy
 * without it (a cached or partially uploaded index.html), build the same
 * markup here so the game still starts instead of crashing on a null element.
 */
function ensureQuizDom() {
  if (document.getElementById('quiz-screen')) return;
  const root = document.createElement('div');
  root.id = 'quiz-screen';
  root.className = 'quiz-overlay hidden';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-labelledby', 'quiz-question');
  root.innerHTML = `
    <div class="quiz-stack">
      <div id="quiz-feedback" class="quiz-feedback" aria-live="polite"></div>
      <div id="quiz-answers" class="quiz-answers"></div>
      <div class="quiz-question-box">
        <span class="hud-label">Checkpoint challenge · <span id="quiz-category"></span></span>
        <div id="quiz-question" class="quiz-question"></div>
        <small class="quiz-hint">Click an answer or press <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></small>
      </div>
    </div>`;
  document.body.append(root);
}

export class QuizManager {
  constructor({ questions = QUESTIONS, onCorrect = () => {}, onWrong = () => {}, onAnswer = () => '' } = {}) {
    this.onAnswer = onAnswer; // (correct) => optional label such as '+20', shown in the feedback line
    this.questions = questions;
    this.onCorrect = onCorrect;
    this.onWrong = onWrong;
    this.used = new Set(); // indices asked this run
    this.current = null; // { index, options: [{ text, correct }] }
    this.locked = false; // true while a feedback flash is playing
    this.isOpen = false;
    this._timer = null;

    ensureQuizDom();
    const $ = (id) => document.getElementById(id);
    this.el = {
      root: $('quiz-screen'),
      category: $('quiz-category'),
      question: $('quiz-question'),
      answers: $('quiz-answers'),
      feedback: $('quiz-feedback'),
    };

    this._onKey = (e) => {
      if (!this.isOpen) return;
      const n = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code];
      if (n !== undefined) {
        e.preventDefault();
        this.choose(n);
      }
    };
    window.addEventListener('keydown', this._onKey);
  }

  /** Swap the question list (a phase may use its own bank); forgets what was asked. */
  setQuestions(questions) {
    if (!questions?.length || questions === this.questions) return;
    this.questions = questions;
    this.used.clear();
  }

  /** Forget which questions were asked (call when a run restarts). */
  resetRun() {
    this.used.clear();
    this.close();
  }

  open() {
    this.isOpen = true;
    this.el.root.classList.remove('hidden');
    this._showNext();
  }

  close() {
    clearTimeout(this._timer);
    this.isOpen = false;
    this.locked = false;
    this.current = null;
    this.el.root.classList.add('hidden');
  }

  /** Pick an unused question index at random (refills the pool when empty). */
  _pickIndex() {
    let pool = [];
    for (let i = 0; i < this.questions.length; i++) if (!this.used.has(i)) pool.push(i);
    if (pool.length === 0) {
      const last = this.current?.index;
      this.used.clear();
      pool = this.questions.map((_, i) => i).filter((i) => i !== last);
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  _showNext() {
    const index = this._pickIndex();
    this.used.add(index);
    const q = this.questions[index];
    const options = shuffle(q.answers.map((text, i) => ({ text, correct: i === 0 })));
    this.current = { index, options };
    this.locked = false;

    this.el.category.textContent = q.category;
    this.el.question.textContent = q.q;
    this.el.feedback.textContent = '';
    this.el.feedback.className = 'quiz-feedback';
    this.el.answers.textContent = '';
    options.forEach((opt, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'quiz-answer';
      const key = document.createElement('kbd');
      key.textContent = String(i + 1);
      const label = document.createElement('span');
      label.textContent = opt.text;
      b.append(key, label);
      b.addEventListener('click', () => this.choose(i));
      b.addEventListener('mouseup', () => b.blur());
      this.el.answers.append(b);
    });
  }

  /** Answer with option `i` (0-2) of the current question. */
  choose(i) {
    if (!this.isOpen || this.locked || !this.current) return;
    const opt = this.current.options[i];
    if (!opt) return;
    this.locked = true;
    const btn = this.el.answers.children[i];
    const pts = this.onAnswer(opt.correct) || '';
    if (opt.correct) {
      btn.classList.add('correct');
      this.el.feedback.textContent = pts ? `Correct! ${pts} · Ride on!` : 'Correct! Ride on!';
      this.el.feedback.className = 'quiz-feedback good';
      this._timer = setTimeout(() => {
        this.close();
        this.onCorrect();
      }, RIGHT_FLASH_MS);
    } else {
      btn.classList.add('wrong');
      this.el.feedback.textContent = pts ? `Not quite. ${pts} · Try another one!` : 'Not quite. Try another one!';
      this.el.feedback.className = 'quiz-feedback bad';
      this.onWrong();
      this._timer = setTimeout(() => this._showNext(), WRONG_FLASH_MS);
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey);
    this.close();
  }
}
