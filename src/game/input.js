// Keyboard + pointer-locked mouse stick -> one input object per frame.
import { params, clamp } from '../core/config.js';

export function createInput(canvas, canLock) {
  const keys = new Set();
  const stick = { x: 0, y: 0, active: 0 };
  const handlers = {};
  let rollQueued = 0, rollDir = 0;
  let invert = params.has('invert');

  addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'KeyI') invert = !invert;
    if (!e.repeat && (e.code === 'KeyZ' || e.code === 'KeyX')) { rollQueued = 1; rollDir = e.code === 'KeyX' ? 1 : -1; }
    if (!e.repeat && handlers[e.code]) handlers[e.code]();
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  canvas.addEventListener('click', () => { if (canLock() && !document.pointerLockElement) canvas.requestPointerLock?.(); });
  const locked = () => document.pointerLockElement === canvas;
  addEventListener('mousemove', (e) => {
    if (!locked()) return;
    stick.x = clamp(stick.x + e.movementX * 0.0032, -1, 1);
    stick.y = clamp(stick.y + e.movementY * 0.002, -1, 1);
    stick.active = 0.25;
  });
  addEventListener('mousedown', (e) => { if (locked()) keys.add(e.button === 2 ? 'Mouse2' : 'Mouse0'); });
  addEventListener('mouseup', (e) => keys.delete(e.button === 2 ? 'Mouse2' : 'Mouse0'));
  addEventListener('contextmenu', (e) => e.preventDefault());

  const k = (...c) => (c.some((x) => keys.has(x)) ? 1 : 0);

  return {
    keys,
    /** register a one-shot key action: on('KeyM', fn) */
    on(code, fn) { handlers[code] = fn; },
    /** call once per frame: the mouse stick springs back when the mouse rests */
    tick(dt) {
      stick.active -= dt;
      if (stick.active <= 0) { const f = Math.exp(-3.5 * dt); stick.x *= f; stick.y *= f; }
    },
    read() {
      let pitch = k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp') - stick.y;   // aircraft style: W = nose down, S = nose up
      if (invert) pitch = -pitch;
      return {
        pitch: Math.sign(pitch) * Math.abs(clamp(pitch, -1, 1)) ** 1.7,
        turn: ((t) => Math.sign(t) * Math.abs(t) ** 1.5)(clamp(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + stick.x, -1, 1)),
        strafe: k('KeyE') - k('KeyQ'),
        boost: !!k('Space', 'Mouse0'),
        lift: !!k('ShiftLeft', 'ShiftRight', 'Mouse2'),
        roll: rollQueued ? (rollQueued--, rollDir) : 0,
      };
    },
  };
}

export const NO_INPUT = { pitch: 0, turn: 0, strafe: 0, boost: false, lift: false, roll: 0 };
