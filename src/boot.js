// Boot gate: checks the player's hardware before loading the game.
//   phones / tablets            -> blocked (keyboard + mouse game, too heavy)
//   no WebGL2 / software GPU    -> blocked
//   weak GPU / CPU / RAM        -> allowed, starts in low quality with a warning
// The verdict and the minimum requirements are shown on the title screen.

const MIN = [
  'Компьютер или ноутбук с клавиатурой и мышью (телефоны и планшеты не поддерживаются)',
  'Браузер с WebGL 2: Chrome / Edge / Яндекс 110+, Safari 16.4+, Firefox 115+',
  'Видеокарта уровня Apple M1, Intel Iris Xe, GeForce GTX 1050, Radeon RX 560 или новее',
  'Процессор от 4 потоков, память от 8 ГБ',
  'Экран от 1280 × 720',
];

function isMobile() {
  const ua = navigator.userAgent;
  if (navigator.userAgentData?.mobile) return true;
  if (/Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(ua)) return true;
  // iPadOS pretends to be a Mac: a "Mac" with a touch screen is an iPad
  if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return true;
  return false;
}

function gpuInfo() {
  const c = document.createElement('canvas');
  const gl = c.getContext('webgl2');
  if (!gl) return null;
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const info = {
    name,
    floatRT: !!gl.getExtension('EXT_color_buffer_float'),
    maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE),
  };
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return info;
}

export function checkHardware() {
  const fail = [], warn = [];
  if (isMobile()) fail.push('телефон или планшет — игра только для компьютера');
  const g = gpuInfo();
  if (!g) fail.push('браузер не поддерживает WebGL 2');
  else {
    if (/SwiftShader|llvmpipe|softpipe|Basic Render|Software/i.test(g.name)) fail.push('видеокарта не используется (программная отрисовка) — включи аппаратное ускорение в браузере');
    if (!g.floatRT) fail.push('видеокарта не умеет float-текстуры (нужны для океана)');
    if (g.maxTex < 4096) fail.push('слишком слабая видеокарта (текстуры < 4096)');
    // old / low-end integrated graphics: playable on low
    if (/Intel.*(HD Graphics|UHD Graphics [56]\d\d|HD \d{3,4})|Mali|Adreno|PowerVR|GeForce (GT|MX1)|Radeon R[2-5] /i.test(g.name)) warn.push('слабая встроенная видеокарта');
  }
  const cores = navigator.hardwareConcurrency || 4;
  if (cores < 4) warn.push(`процессор: ${cores} потока`);
  const mem = navigator.deviceMemory; // Chrome only, rounded down, max 8
  if (mem && mem < 4) warn.push(`память: ~${mem} ГБ`);
  if (Math.min(screen.width, screen.height) < 600 || Math.max(screen.width, screen.height) < 1100) warn.push('маленький экран');
  return { ok: fail.length === 0, low: warn.length > 0, fail, warn, gpu: g?.name || '—', cores, mem };
}

function render(res) {
  const box = document.getElementById('hw');
  if (!box) return;
  const gpu = res.gpu.replace(/^ANGLE \((.*)\)$/, '$1').replace(/, Unspecified Version|Direct3D11 vs_\S+ ps_\S+|ANGLE Metal Renderer: /g, '');
  const verdict = !res.ok ? `<b class="bad">ЗАПУСК НЕВОЗМОЖЕН</b>: ${res.fail.join('; ')}`
    : res.low ? `<b class="mid">ЗАПУСТИТСЯ НА НИЗКОМ КАЧЕСТВЕ</b>: ${res.warn.join('; ')}`
      : '<b class="good">ЖЕЛЕЗО ПОДХОДИТ</b>';
  box.innerHTML = `<div class="hwv">${verdict}</div>
    <div class="hwme">твоё: ${gpu} · ${res.cores} потоков${res.mem ? ` · ~${res.mem}+ ГБ` : ''}</div>
    <details><summary>минимальные требования</summary><ul>${MIN.map((m) => `<li>${m}</li>`).join('')}</ul></details>`;
}

const res = checkHardware();
window.__hw = res;
render(res);
if (!res.ok) {
  const go = document.getElementById('go'), load = document.getElementById('load');
  if (go) go.style.display = 'none';
  if (load) load.textContent = '';
} else {
  if (res.low && !new URLSearchParams(location.search).has('q')) window.__RAZLOM_Q = 'low';
  import('./main.js');
}
