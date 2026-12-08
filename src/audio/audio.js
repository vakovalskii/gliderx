// Sound: music playlist, wind/sea/underwater beds, one-shots; owns the AudioContext and wires glider.js + watersfx.js
// (assets in public/audio, public/music — credits in THIRD_PARTY_NOTICES.md).
// Loops are made seamless at load time (tail crossfaded into head), then driven by
// flight state: pitch/filter/gain follow throttle, speed, spray, depth.
// Music: two playlists (sky / sea) streamed with crossfades; N = next track.

import { createGlider } from './glider.js';
import { createWaterSfx } from './watersfx.js';
import { loadMix, saveMix, resetMix } from './mix.js';

const SFX = {
  under: 'under', wind: 'wind', spray: 'spray', bubbles: 'bubbles',
  whoosh: 'whoosh', bubble: 'bubble', surf1: 'surf-1', surf2: 'surf-2',
  flyby1: 'flyby-1', flyby2: 'flyby-2', flyby3: 'flyby-3', fly: 'fly',
  s01: 'splash-01', s03: 'splash-03', s05: 'splash-05', s07: 'splash-07', s11: 'splash-11', s13: 'splash-13', s15: 'splash-15',
};
const SPLASHES = ['s01', 's03', 's05', 's07', 's11', 's13', 's15'];

export const MUSIC = {
  sky: [
    ['sky-observing-the-star', 'Another Space Background Track', 'yd'],
    ['sky-deep-space-array', 'Deep Space Array', 'tozan'],
    ['sky-galactic-temple', 'Galactic Temple', 'yd'],
    ['sky-calm-synthwave', 'Calm Ambient 2', 'cynicmusic'],
    ['sky-exploration-theme', 'Exploration Theme', 'Cleyton Kauffman'],
    ['sky-another-august', 'Another August', 'cynicmusic'],
  ],
  sea: [
    ['sea-underwater-world', 'Underwater World', 'Indieteur'],
    ['sea-deep-sea', 'Deep Sea', 'umplix'],
    ['sea-eyes-of-the-ocean', 'Eyes of the Ocean', 'Tsorthan Grove'],
  ],
};

function loopable(ctx, buf, fade = 0.3) {
  const F = Math.min(Math.floor(fade * buf.sampleRate), Math.floor(buf.length / 3));
  const N = buf.length - F;
  const out = ctx.createBuffer(buf.numberOfChannels, N, buf.sampleRate);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const src = buf.getChannelData(c), dst = out.getChannelData(c);
    dst.set(src.subarray(0, N));
    for (let i = 0; i < F; i++) {
      const t = i / F;
      dst[i] = src[i] * Math.sqrt(t) + src[N + i] * Math.sqrt(1 - t); // equal-power crossfade of tail into head
    }
  }
  return out;
}

export class Audio {
  constructor() { this.ctx = null; this.musicOn = true; this.onTrack = null; this.mix = loadMix(); this.mixNodes = {}; }

  // ---------- mixer ----------
  /** a per-layer gain node feeding `dest` (one node per layer key, created lazily) */
  mx(key, dest = this.master) {
    let n = this.mixNodes[key];
    if (!n) {
      n = this.mixNodes[key] = this.ctx.createGain();
      const m = this.mix[key] || { on: true, vol: 1 };
      n.gain.value = m.on ? m.vol : 0;
      n.connect(dest);
    }
    return n;
  }
  setMix(key, on, vol) {
    this.mix[key] = { on, vol };
    saveMix(this.mix);
    const n = this.mixNodes[key];
    if (n && this.ctx) n.gain.setTargetAtTime(on ? vol : 0, this.ctx.currentTime, 0.05);
  }
  resetMix() {
    this.mix = resetMix();
    for (const k in this.mix) this.setMix(k, this.mix[k].on, this.mix[k].vol);
  }

  async start() {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain(); this.master.gain.value = 0;
    this.master.gain.linearRampToValueAtTime(1, ctx.currentTime + 2.5);
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000; this.lp.Q.value = 0.8;
    this.comp = ctx.createDynamicsCompressor(); this.comp.threshold.value = -12; this.comp.ratio.value = 3;
    this.bassCut = ctx.createBiquadFilter(); this.bassCut.type = 'lowshelf'; this.bassCut.frequency.value = 120; this.bassCut.gain.value = -6;
    // brick-wall-ish limiter at the very end so stacked layers never clip
    this.limiter = ctx.createDynamicsCompressor();
    // WebAudio compressors add automatic makeup gain, so the limiter alone still let peaks reach +0.9 dBFS
    // (measured on a screen recording): limit lower, faster, and trim the output to keep ~1 dB of headroom
    this.limiter.threshold.value = -6; this.limiter.knee.value = 0; this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.001; this.limiter.release.value = 0.15;
    this.outTrim = ctx.createGain(); this.outTrim.gain.value = 0.7;
    this.master.connect(this.bassCut).connect(this.lp).connect(this.comp).connect(this.limiter).connect(this.outTrim).connect(ctx.destination);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = 0.95;
    this.musicBus.connect(this.mx('music', this.comp));

    // load everything in parallel
    const B = (this.buf = {});
    await Promise.all(Object.entries(SFX).map(async ([k, f]) => {
      const r = await fetch(`/audio/${f}.mp3`);
      B[k] = await ctx.decodeAudioData(await r.arrayBuffer());
    }));
    for (const k of ['under', 'wind', 'spray', 'bubbles']) B[k] = loopable(ctx, B[k], 0.3);

    // continuous voices
    const voice = (buf, { filter, f = 20000, q = 0.7, pan = 0, rate = 1, mix, dest } = {}) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
      s.loopStart = 0; s.loopEnd = buf.duration;
      const g = ctx.createGain(); g.gain.value = 0;
      let node = s;
      let fl = null;
      if (filter) { fl = ctx.createBiquadFilter(); fl.type = filter; fl.frequency.value = f; fl.Q.value = q; node = node.connect(fl); }
      const p = ctx.createStereoPanner(); p.pan.value = pan;
      node.connect(g).connect(p).connect(mix ? this.mx(mix, dest || this.master) : (dest || this.master));
      s.start(ctx.currentTime, Math.random() * buf.duration * 0.9);
      return { s, g, f: fl, p };
    };
    // GliderX engine: recorded loops, see glider.js
    this.glider = await createGlider(ctx, this.mx('eng-master'));
    const noise = (brown) => {
      const n = ctx.createBuffer(2, ctx.sampleRate * 4, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = n.getChannelData(c); let last = 0;
        for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; d[i] = brown ? (last = (last + 0.02 * w) / 1.02) * 3.5 : w * 0.5; }
      }
      return loopable(ctx, n, 0.2);
    };
    const brown = noise(true), white = noise(false);
    this.v = {
      thrL: voice(white, { filter: 'bandpass', f: 2400, q: 1.5, pan: -0.8, mix: 'thr' }),
      thrR: voice(white, { filter: 'bandpass', f: 2600, q: 1.5, pan: 0.8, mix: 'thr' }),
      lift: voice(brown, { filter: 'bandpass', f: 350, q: 0.8, mix: 'lift' }),
      wind: voice(B.wind, { filter: 'bandpass', f: 900, q: 0.5, mix: 'wind' }),
      spray: voice(B.spray, { filter: 'highpass', f: 300, mix: 'spray' }),
      sea: voice(loopable(ctx, B.surf1, 1.5), { filter: 'lowpass', f: 3000, mix: 'sea' }),
      sea2: voice(loopable(ctx, B.surf2, 1.5), { filter: 'lowpass', f: 2200, pan: 0.3, mix: 'sea' }),
      under: voice(B.under, { mix: 'under' }),
      bubbles: voice(B.bubbles, { mix: 'bubbles' }),
    };
    this.waterSfx = await createWaterSfx(ctx, this.mx('water'));
    this.surfT = 2;
    this.ready = true;

    // music
    this.mood = 'sky';
    this.track = null;
    this.playNext();
  }

  // ---------- music ----------
  playNext(mood = this.mood) {
    if (!this.ctx) return;
    this.mood = mood;
    // tracks the player picked on /tracks.html (all if nothing chosen / nothing left in this mood)
    let pickedIds = null;
    try { pickedIds = JSON.parse(localStorage.getItem('razlom.music.enabled') || 'null'); } catch {}
    let list = MUSIC[mood];
    if (pickedIds) {
      const all = [...MUSIC.sky, ...MUSIC.sea];
      const f = all.filter((tr) => pickedIds.includes(tr[0]) && (mood === 'sea' ? MUSIC.sea.includes(tr) : true));
      if (f.length) list = f;
    }
    let pick;
    // the flight always opens with Exploration Theme (if it's in the picked list), then shuffles
    const opener = !this.track && mood === 'sky' && list.find((tr) => tr[0] === 'sky-exploration-theme');
    if (opener) pick = opener;
    else do { pick = list[Math.floor(Math.random() * list.length)]; } while (list.length > 1 && this.track && pick[0] === this.track.id);
    const el = new window.Audio(`/music/${pick[0]}.mp3`);
    el.crossOrigin = 'anonymous';
    const src = this.ctx.createMediaElementSource(el);
    const g = this.ctx.createGain(); g.gain.value = 0;
    src.connect(g).connect(this.musicBus);
    const t = this.ctx.currentTime;
    g.gain.linearRampToValueAtTime(1, t + 3);
    if (this.track) {
      const old = this.track;
      old.g.gain.cancelScheduledValues(t);
      old.g.gain.setValueAtTime(old.g.gain.value, t);
      old.g.gain.linearRampToValueAtTime(0, t + 3);
      setTimeout(() => { old.el.pause(); old.src.disconnect(); }, 3200);
    }
    el.addEventListener('ended', () => { if (this.track && this.track.el === el) this.playNext(); });
    el.play().catch(() => {});
    this.track = { id: pick[0], el, src, g };
    this.onTrack?.(pick[1], pick[2]);
  }

  toggleMusic() {
    if (!this.ctx) return;
    this.musicOn = !this.musicOn;
    this.musicBus.gain.setTargetAtTime(this.musicOn ? 0.95 : 0, this.ctx.currentTime, 0.4);
  }

  // ---------- one-shots ----------
  shot(key, gain = 1, rate = 1, pan = 0, mix = null) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const s = ctx.createBufferSource(); s.buffer = this.buf[key]; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = gain;
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    s.connect(g).connect(p).connect(mix ? this.mx(mix) : this.master);
    s.start();
  }
  splash(k) {
    if (!this.ready || this.splashCd > this.ctx.currentTime) return;
    this.splashCd = this.ctx.currentTime + 0.18;
    const key = SPLASHES[Math.floor(Math.random() * SPLASHES.length)];
    this.shot(key, 0.25 + 0.35 * k, 0.7 + Math.random() * 0.35, (Math.random() - 0.5) * 0.8, 'one-splash');
    if (k > 0.7) this.shot('surf1', 0.3 * k, 1.1, 0, 'one-splash');
  }
  whoosh(k = 1) { this.shot('whoosh', 0.7 * k, 0.9 + Math.random() * 0.25, (Math.random() - 0.5) * 0.6, 'one-whoosh'); }
  flyby(k = 1, pan = 0) { this.shot(['flyby1', 'flyby2', 'flyby3', 'fly'][Math.floor(Math.random() * 4)], 0.7 * k, 0.95 + Math.random() * 0.15, pan, 'one-flyby'); }
  impact(k) {
    if (!this.ready || this.impactCd > this.ctx.currentTime) return;
    this.impactCd = this.ctx.currentTime + 0.3;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, t0); o.frequency.exponentialRampToValueAtTime(32, t0 + 0.35);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.9 * k, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
    o.connect(g).connect(this.master); o.start(t0); o.stop(t0 + 0.5);
    this.shot('whoosh', 0.4 * k, 0.6, 0);
  }

  // ---------- per-frame ----------
  update(s) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, V = this.v;
    const set = (param, v, tc = 0.08) => param.setTargetAtTime(v, t, tc);
    const th = Math.min(1.6, s.main), sp = s.speed / 60;
    const u = s.under ? 1 : 0;

    set(this.lp.frequency, u ? 650 : 20000, 0.15);
    {
      // intensity: speed, acceleration, boost, flow
      const acc = (s.speed - (this.prevSpeed ?? s.speed)) * 60; this.prevSpeed = s.speed;
      this.acc = (this.acc || 0) + (Math.max(0, acc) - (this.acc || 0)) * 0.05;
      const I = Math.min(1.4, Math.min(1, s.speed / 300) * 0.6 + Math.min(1, this.acc / 25) * 0.35 + (s.boost ? 0.3 : 0) + (s.flow || 0) * 0.15);
      this.glider.update(s.speed, th, s.boost, s.flow || 0, I, u, 1 / 60, s.mega || 0);
      // rock suddenly beside you at speed -> fly-by
      const w = s.walls || 0;
      if (w > 0.4 && (this.prevWalls || 0) <= 0.4 && s.speed > 60 && !u) this.glider.swell(Math.min(1, s.speed / 200), (Math.random() - 0.5) * 1.4);
      this.prevWalls = w;
    }
    // RCS thrusters (stereo) and lift jets
    set(V.thrL.g.gain, Math.min(1, s.sideL) * 0.32, 0.04);
    set(V.thrR.g.gain, Math.min(1, s.sideR) * 0.32, 0.04);
    set(V.lift.g.gain, s.lift * 0.4, 0.05);
    // air and water
    set(V.wind.g.gain, (1 - u) * Math.min(0.75, 0.04 + sp * sp * 0.09 + (s.agl > 300 ? 0.1 : 0)), 0.15);
    set(V.wind.s.playbackRate, 0.75 + Math.min(0.9, sp * 0.18), 0.2);
    set(V.wind.f.frequency, 400 + s.speed * 9, 0.2);
    set(V.spray.g.gain, 0, 0.08); // replaced by watersfx layers
    this.waterSfx.update({ agl: s.agl, salt: s.salt, speed: s.speed, aglWater: s.aglWater ?? 50, overWater: s.overWater, submerge: s.submerge || 0, slip: s.slip || 0, waterH: s.waterH ?? 0, under: !!u }, 1 / 60);
    // the sea itself: a constant bed of breaking waves, louder the lower you skim
    const seaK = (1 - u) * (s.overWater ? 1 : 0.25) * Math.max(0, 1 - s.agl / 120);
    set(V.sea.g.gain, seaK * 0.28, 0.4);
    set(V.sea2.g.gain, seaK * 0.18, 0.4);
    set(V.sea.f.frequency, 1200 + seaK * 4000, 0.3);
    set(V.spray.s.playbackRate, 0.85 + s.spray * 0.35, 0.1);
    set(V.under.g.gain, u * (0.55 + th * 0.2), 0.2);
    set(V.under.s.playbackRate, 0.8 + th * 0.3, 0.3);
    set(V.bubbles.g.gain, u * 0.45, 0.2);

    if (s.boost && !this.wasBoost) this.glider.boost();
    // hard pull / snap turn -> the howl swells and bends
    const gk = s.gload || 0;
    this.prevG = gk;
    this.wasBoost = s.boost;
    if (s.roll) { this.whoosh(0.6); this.glider.swell(1); }

    // music: switch mood with the world (hysteresis so a short dip doesn't flip it)
    this.moodT = (this.moodT || 0) + (u ? 1 : -1) / 60;
    this.moodT = Math.max(-2, Math.min(2, this.moodT));
    const want = this.moodT > 1.2 ? 'sea' : this.moodT < -1.2 ? 'sky' : this.mood;
    if (want !== this.mood) this.playNext(want);
    set(this.musicBus.gain, this.musicOn ? 0.95 + 0.2 * s.flow : 0, 0.8);
  }
}
