/**
 * InputManager
 * Maps raw keyboard events to game actions, tracks held keys and per-frame
 * "just pressed" edges, and buffers jump presses so a jump tapped slightly
 * before landing still fires (jump buffering).
 */

const KEY_BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  respawn: ['KeyR'],
  pause: ['Escape', 'KeyP'],
  confirm: ['Enter', 'NumpadEnter'],
};

// Keys whose default browser behaviour (scrolling) should be suppressed.
const PREVENT_DEFAULT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

const isTextField = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

export const JUMP_BUFFER_TIME = 0.15; // seconds

export class InputManager {
  constructor(target = window) {
    this.held = new Set(); // physical key codes currently down
    this.pressedThisFrame = new Set(); // actions pressed since last endFrame()
    this.jumpBufferTimer = 0;
    this.virtual = new Set(); // actions held by on-screen touch buttons (TouchControls)

    this.codeToAction = new Map();
    for (const [action, codes] of Object.entries(KEY_BINDINGS)) {
      for (const code of codes) this.codeToAction.set(code, action);
    }

    this._onKeyDown = (e) => {
      if (isTextField(e.target) && e.code !== 'Escape') return; // typing a name must not ride the bike
      if (PREVENT_DEFAULT.has(e.code)) e.preventDefault();
      const action = this.codeToAction.get(e.code);
      if (!e.repeat && action) {
        this.pressedThisFrame.add(action);
        if (action === 'jump') this.jumpBufferTimer = JUMP_BUFFER_TIME;
      }
      this.held.add(e.code);
    };
    this._onKeyUp = (e) => this.held.delete(e.code);
    this._onBlur = () => {
      this.held.clear();
      this.virtual.clear();
    };

    target.addEventListener('keydown', this._onKeyDown);
    target.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    this.target = target;
  }

  /** True while any key bound to the action is held. */
  isDown(action) {
    const codes = KEY_BINDINGS[action];
    if (this.virtual.has(action)) return true;
    return codes ? codes.some((c) => this.held.has(c)) : false;
  }

  /**
   * Hold an action from a non-keyboard source (on-screen touch buttons).
   * Behaves like a key going down: fires the "just pressed" edge and buffers jumps.
   */
  press(action) {
    if (this.virtual.has(action)) return;
    this.virtual.add(action);
    this.pressedThisFrame.add(action);
    if (action === 'jump') this.jumpBufferTimer = JUMP_BUFFER_TIME;
  }

  /** Release an action held with press(). */
  release(action) {
    this.virtual.delete(action);
  }

  /** Release every action held with press(). */
  releaseAll() {
    this.virtual.clear();
  }

  /** True only on the frame the action was first pressed. */
  wasPressed(action) {
    return this.pressedThisFrame.has(action);
  }

  /** -1..1 throttle axis (forward minus back). */
  get throttle() {
    return (this.isDown('forward') ? 1 : 0) - (this.isDown('back') ? 1 : 0);
  }

  /** -1..1 steer axis. Positive = left (increases heading). */
  get steer() {
    return (this.isDown('left') ? 1 : 0) - (this.isDown('right') ? 1 : 0);
  }

  /** Is a buffered jump waiting to be used? */
  get hasBufferedJump() {
    return this.jumpBufferTimer > 0;
  }

  /** Consume the buffered jump (returns true if one was available). */
  consumeJump() {
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = 0;
      return true;
    }
    return false;
  }

  /** Call once per frame before game logic. */
  update(dt) {
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
  }

  /** Call once per frame after game logic to clear edge-triggered state. */
  endFrame() {
    this.pressedThisFrame.clear();
  }

  /** Drop any held/buffered input (e.g. on respawn or pause). */
  reset() {
    this.jumpBufferTimer = 0;
    this.pressedThisFrame.clear();
  }

  dispose() {
    this.target.removeEventListener('keydown', this._onKeyDown);
    this.target.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }
}
