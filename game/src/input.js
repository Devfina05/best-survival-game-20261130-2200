// Emberfall — keyboard and mouse state, translated into world coordinates
// through the camera. The game reads this, never the DOM events directly.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.up = false;
    this.down = false;
    this.left = false;
    this.right = false;
    this.mouseDown = false;
    this.mouseX = 0;
    this.mouseY = 0;
    // World position under the cursor; main.js keeps this fresh each frame.
    this.mouseWorldX = 0;
    this.mouseWorldY = 0;
    this.pressed = new Set(); // keys pressed since the last frame was read
    this._down = new Set();

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this._down.add(e.code);
      this.pressed.add(e.code);
      if (e.code === 'ArrowUp' || e.code === 'KeyW') this.up = true;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') this.down = true;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.right = true;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this._down.delete(e.code);
      if (e.code === 'ArrowUp' || e.code === 'KeyW') this.up = false;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') this.down = false;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.right = false;
    });
    canvas.addEventListener('mousedown', (e) => {
      this.mouseDown = true;
      this.trackMouse(e);
    });
    window.addEventListener('mouseup', () => { this.mouseDown = false; });
    canvas.addEventListener('mousemove', (e) => this.trackMouse(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('blur', () => {
      this.up = this.down = this.left = this.right = false;
      this.mouseDown = false;
    });
  }

  trackMouse(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseX = e.clientX - rect.left;
    this.mouseY = e.clientY - rect.top;
  }

  // Was this key pressed since the last call to endFrame?
  wasPressed(code) {
    return this.pressed.has(code);
  }

  endFrame() {
    this.pressed.clear();
  }
}
