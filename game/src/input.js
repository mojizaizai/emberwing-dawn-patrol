// Keyboard and mouse input, normalised into one steering vector.
//
// The mouse steers by offset from screen centre (move right to bank right,
// up to climb), WASD and the arrow keys steer by deflection, and whichever
// was touched most recently wins, so a player can grab either mid-flight.
// Discrete actions (boost, barrel roll, pause, mute, confirm) are exposed
// as edge-triggered flags the main loop consumes once per press.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouseX = 0; // -1..1 offset from centre
    this.mouseY = 0;
    this.mouseActive = false;
    this.pressed = new Set(); // edge-triggered action names
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) {
        if (k === ' ') this.pressed.add('roll');
        if (k === 'enter') this.pressed.add('confirm');
        if (k === 'p' || k === 'escape') this.pressed.add('pause');
        if (k === 'm') this.pressed.add('mute');
        if (k === 'r') this.pressed.add('restart');
      }
      this.keys.add(k);
      this.mouseActive = false;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    const point = (clientX, clientY) => {
      const r = canvas.getBoundingClientRect();
      this.mouseX = clamp(((clientX - r.left) / r.width) * 2 - 1, -1, 1);
      this.mouseY = clamp(((clientY - r.top) / r.height) * 2 - 1, -1, 1);
      this.mouseActive = true;
    };
    canvas.addEventListener('pointermove', (e) => point(e.clientX, e.clientY));
    canvas.addEventListener('pointerdown', (e) => {
      point(e.clientX, e.clientY);
      this.pressed.add('confirm');
    });
  }

  /** Steering vector: x right, y up, each -1..1. */
  steer() {
    let x = 0;
    let y = 0;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) y += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) y -= 1;
    if (x === 0 && y === 0 && this.mouseActive) {
      // Dead zone in the middle so the plane settles instead of hunting.
      x = Math.abs(this.mouseX) < 0.06 ? 0 : this.mouseX;
      y = Math.abs(this.mouseY) < 0.08 ? 0 : -this.mouseY;
    }
    return { x, y };
  }

  get boosting() {
    return this.keys.has('shift');
  }

  /** True once per press of the named action. */
  take(action) {
    if (!this.pressed.has(action)) return false;
    this.pressed.delete(action);
    return true;
  }

  clearPresses() {
    this.pressed.clear();
  }
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}
