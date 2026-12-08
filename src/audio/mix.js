// Per-layer volume state (localStorage razlom.mix.v3): audio.js routes every layer through mx(key).
// Saved to localStorage, so a mix you like survives reloads. L opens the panel.

export const LAYERS = [
  // group, key, label, default on, default volume (1 = 100%)
  ['Общая громкость', 'eng-master', 'Двигатель — общая громкость', true, 0.8],





  ['Манёвры', 'thr', 'Боковые дюзы', true, 1],
  ['Манёвры', 'lift', 'Подъёмные дюзы', true, 1],
  ['Манёвры', 'one-whoosh', 'Свист на форсаже и бочке', true, 1],
  ['Манёвры', 'one-flyby', 'Пролёт истребителя у скал', true, 1],

  ['Окружение', 'water', 'Вода под корпусом', true, 1],
  ['Окружение', 'wind', 'Ветер', true, 1],
  ['Окружение', 'sea', 'Море, фон волн', true, 1],
  ['Окружение', 'one-surf', 'Удары волн', true, 1],
  ['Окружение', 'spray', 'Брызги', true, 1],
  ['Окружение', 'one-splash', 'Всплески', true, 1],
  ['Окружение', 'under', 'Под водой: гул', true, 1],
  ['Окружение', 'bubbles', 'Под водой: пузыри', true, 1],

  ['Музыка', 'music', 'Музыка', true, 1],
];

const KEY = 'razlom.mix.v3'; // bump when defaults change so old saved mixes don't mask them

export function loadMix() {
  const m = {};
  for (const [, k, , on, vol] of LAYERS) m[k] = { on, vol };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    for (const k in saved) if (m[k]) Object.assign(m[k], saved[k]);
  } catch { /* corrupted -> defaults */ }
  return m;
}

export function saveMix(m) { localStorage.setItem(KEY, JSON.stringify(m)); }
export function resetMix() { localStorage.removeItem(KEY); return loadMix(); }
