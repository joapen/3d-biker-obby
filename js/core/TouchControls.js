/**
 * TouchControls
 * On-screen buttons for phones and tablets. They feed the same InputManager
 * actions as the keyboard (press/release), so bike physics, coyote time and
 * jump buffering behave exactly as on desktop.
 *
 * Layout (landscape): steer left/right under the left thumb; gas, brake and
 * jump under the right thumb; pause and respawn as small buttons at the top.
 * A thumb can slide from one button to the next (e.g. gas -> jump) without
 * lifting, and several fingers work at once.
 *
 * Only built on touch devices (coarse pointer or touch points); desktop is
 * untouched. The buttons show only while riding (body[data-state="PLAYING"]).
 * In portrait on a phone a "rotate your phone" screen covers the game.
 */

const HOLD_ACTIONS = new Set(['left', 'right', 'forward', 'back', 'jump']);

const BUTTONS = [
  { action: 'left', cls: 'tc-left', label: '◀', aria: 'Steer left' },
  { action: 'right', cls: 'tc-right', label: '▶', aria: 'Steer right' },
  { action: 'forward', cls: 'tc-gas', label: 'GAS', aria: 'Accelerate' },
  { action: 'back', cls: 'tc-brake', label: 'BRAKE', aria: 'Brake / reverse' },
  { action: 'jump', cls: 'tc-jump', label: 'JUMP', aria: 'Jump' },
  { action: 'pause', cls: 'tc-small tc-pause', label: 'II', aria: 'Pause' },
  { action: 'respawn', cls: 'tc-small tc-respawn', label: '↺', aria: 'Respawn at checkpoint' },
];

/** True on phones and tablets (also touch laptops whose main pointer is a finger). */
export function isTouchDevice() {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  return Boolean(coarse || (navigator.maxTouchPoints > 0 && 'ontouchstart' in window));
}

export class TouchControls {
  /**
   * @param {import('./InputManager.js').InputManager} input
   * @param {{ onPortrait?: () => void }} [opts]  called when a phone turns to portrait
   */
  constructor(input, { onPortrait } = {}) {
    this.input = input;
    this.enabled = isTouchDevice();
    this.pointers = new Map(); // pointerId -> action under that finger (or null)
    this.active = new Set(); // hold actions currently pressed by touch
    if (!this.enabled) return;

    document.body.classList.add('touch');
    this.root = this._build();
    document.body.appendChild(this.root);
    this._buildRotateScreen();

    const onDown = (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      e.preventDefault();
      btn.setPointerCapture?.(e.pointerId); // keep getting moves when the thumb slides off
      this.pointers.set(e.pointerId, btn.dataset.action);
      this._sync(btn.dataset.action);
    };
    const onMove = (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const under = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-action]');
      const action = under && this.root.contains(under) ? under.dataset.action : null;
      if (action === this.pointers.get(e.pointerId)) return;
      this.pointers.set(e.pointerId, HOLD_ACTIONS.has(action) ? action : null); // only slide onto hold buttons
      this._sync();
    };
    const onUp = (e) => {
      if (!this.pointers.delete(e.pointerId)) return;
      this._sync();
    };
    this.root.addEventListener('pointerdown', onDown);
    this.root.addEventListener('pointermove', onMove);
    this.root.addEventListener('pointerup', onUp);
    this.root.addEventListener('pointercancel', onUp);
    this.root.addEventListener('contextmenu', (e) => e.preventDefault()); // no long-press menu

    // A tap anywhere skips the finish celebration (Enter on a keyboard).
    document.getElementById('game-container')?.addEventListener('pointerdown', () => {
      if (document.body.dataset.state === 'CELEBRATING') this._tap('confirm');
    });

    // Phones held upright: pause the ride so the rotate screen never costs a wipeout.
    this.portraitQuery = window.matchMedia('(orientation: portrait) and (max-width: 600px)');
    const onOrient = () => {
      if (this.portraitQuery.matches) {
        this.releaseAll();
        onPortrait?.();
      }
    };
    this.portraitQuery.addEventListener?.('change', onOrient);
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseAll();
    });
  }

  /** Mirror the game state on <body> so CSS shows the buttons only while riding. */
  setState(state) {
    document.body.dataset.state = state;
    if (state !== 'PLAYING') this.releaseAll();
  }

  /** True when a phone is held upright (the rotate screen is showing). */
  get isPortrait() {
    return Boolean(this.portraitQuery?.matches);
  }

  releaseAll() {
    this.pointers.clear();
    this._sync();
  }

  /** Recompute held actions from the fingers down; `tapped` is a tap-only button just pressed. */
  _sync(tapped) {
    if (tapped && !HOLD_ACTIONS.has(tapped)) {
      this._tap(tapped);
      return;
    }
    const next = new Set([...this.pointers.values()].filter((a) => HOLD_ACTIONS.has(a)));
    for (const a of this.active) if (!next.has(a)) this.input.release(a);
    for (const a of next) if (!this.active.has(a)) this.input.press(a);
    this.active = next;
    if (this.root) {
      for (const b of this.root.querySelectorAll('[data-action]')) b.classList.toggle('down', next.has(b.dataset.action));
    }
  }

  /** One-shot action (pause, respawn, confirm): fires its "just pressed" edge. */
  _tap(action) {
    this.input.press(action);
    this.input.release(action);
  }

  _build() {
    const root = document.createElement('div');
    root.id = 'touch-controls';
    root.setAttribute('aria-label', 'Touch controls');
    for (const b of BUTTONS) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `tc-btn ${b.cls}`;
      el.dataset.action = b.action;
      el.textContent = b.label;
      el.setAttribute('aria-label', b.aria);
      el.tabIndex = -1;
      root.appendChild(el);
    }
    return root;
  }

  _buildRotateScreen() {
    const el = document.createElement('div');
    el.id = 'rotate-screen';
    el.innerHTML = '<div class="rotate-icon" aria-hidden="true">📱</div>'
      + '<p><strong>Turn your phone sideways</strong></p><p class="note">The course needs a landscape screen.</p>';
    document.body.appendChild(el);
  }
}
