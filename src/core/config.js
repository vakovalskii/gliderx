// URL flags, quality preset and tiny math helpers shared by every module.
export const params = new URLSearchParams(location.search);

// ?q=low|high|auto (auto = dynamic resolution)
export const QUALITY = params.get('q') || window.__RAZLOM_Q || 'auto';   // boot.js sets 'low' on weak hardware
export const MAX_DPR = Math.min(
  window.devicePixelRatio,
  Number(params.get('dpr')) || (QUALITY === 'high' ? 2 : QUALITY === 'low' ? 0.85 : 1.5)
);

// frame cap: 60 fps by default (a 120 Hz laptop otherwise renders twice the frames and heats up); ?fps=120 or ?fps=0 (uncapped)
export const FPS_CAP = params.has('fps') ? Number(params.get('fps')) : 60;

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt));
