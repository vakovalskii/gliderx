// Title screen + flight HUD (DOM). Reads ship state, writes text/bars.
import { clamp } from '../core/config.js';
import { CEIL_SOFT, CEIL_HARD } from '../ship/ship.js';

const DIRS = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'];
const el = (id) => document.getElementById(id);

export function createHud() {
  const h = {
    root: el('hud'), spd: el('spd'), alt: el('alt'), altUnit: document.querySelector('#alt + .unit'), flow: el('flowbar'), heat: el('heatbar'), heatLbl: el('heatlbl'), ceil: el('ceilbar'),
    hdg: el('hdg'), warn: el('warn'), fps: el('fps'), hold: el('hold'), ge: el('ge'),
    start: el('start'), go: el('go'), load: el('load'),
  };
  return {
    onStart(fn) {
      h.go.addEventListener('click', fn);
    },
    showFlight() {
      h.start.classList.add('gone');
      h.root.classList.remove('hidden');
    },
    toggle() { h.root.classList.toggle('hidden'); },
    toast(text) {
      let t = document.getElementById('toast');
      if (!t) { t = document.createElement('div'); t.id = 'toast'; h.root.appendChild(t); }
      t.textContent = text;
      t.classList.add('show');
      clearTimeout(this._tt);
      this._tt = setTimeout(() => t.classList.remove('show'), 5000);
    },
    loading(progress) {
      h.load.textContent = progress < 0.98 ? `генерация мира… ${Math.round(progress * 100)}%` : '';
      h.go.disabled = progress < 0.6;
    },
    fps(fps, dpr) { h.fps.textContent = `${Math.round(fps)} fps · ${dpr.toFixed(2)}x`; },
    update(ship, autopilot) {
      h.spd.textContent = Math.round(ship.speed * 3.6) + (ship.mach >= 0.8 ? ` · M ${ship.mach.toFixed(2)}` : '');
      h.alt.textContent = Math.round(ship.agl);
      const lbl = ship.overWater ? 'М НАД ВОДОЙ' : 'М НАД ГРУНТОМ';
      if (h.altUnit.textContent !== lbl) h.altUnit.textContent = lbl;
      h.flow.style.width = (ship.flow * 100).toFixed(1) + '%';
      h.heat.style.width = (ship.heat * 100).toFixed(1) + '%';
      h.heat.classList.toggle('over', ship.overheat);
      const tC = `${ship.overheat ? 'ПЕРЕГРЕВ' : 'КОРПУС'} ${Math.round(20 + ship.heat * 1180)}°C`;
      if (h.heatLbl.textContent !== tC) h.heatLbl.textContent = tC;
      h.ceil.style.height = (clamp(ship.agl / CEIL_HARD, 0, 1) * 100).toFixed(1) + '%';
      h.ceil.classList.toggle('thin', ship.agl > CEIL_SOFT);
      const deg = ((((-ship.yaw * 180) / Math.PI) % 360) + 360) % 360;
      h.hdg.textContent = `${DIRS[Math.round(deg / 45) % 8]} ${Math.round(deg)}°`;
      h.hold.textContent = autopilot
        ? `АВТОПИЛОТ · ${Math.round(ship.holdAlt)} М`
        : ship.hold
          ? `ЛЁГКИЙ РЕЖИМ · АВТОВЫСОТА ${Math.round(ship.holdAlt)} М`
          : `СВОБОДНЫЙ ПОЛЁТ${ship.assist ? '' : ' · БЕЗ АССИСТЕНТА'} · КРЕН ${Math.round(-ship.roll * 57.3)}° ТАНГАЖ ${Math.round(ship.pitch * 57.3)}°`;
      h.ge.style.opacity = (ship.groundBonus * 0.9 + 0.1).toFixed(2);
      h.warn.textContent = ship.underwater ? 'ПОД ВОДОЙ — НОС ВВЕРХ, ЧТОБЫ ВЫНЫРНУТЬ' : ship.agl > CEIL_SOFT ? 'РАЗРЕЖЕННЫЙ ВОЗДУХ — ТЯГА ПАДАЕТ' : ship.danger > 0.6 ? 'СКАЛЫ ВПЕРЕДИ — АССИСТЕНТ ВЕДЁТ' : ship.flow > 0.85 ? 'ПОТОК' : '';
    },
  };
}
