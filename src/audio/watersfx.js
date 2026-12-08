// Water + sand around the hull, built from real recordings
// (public/audio/water, public/audio/sand — credits in THIRD_PARTY_NOTICES.md):
//   cushion — fine spray sizzle under the air cushion (rain on a pond), louder low & fast
//   rooster — the plume behind (cruise-ship wake), churn — heavy foam roar (ferry stern)
//   drops   — spray falling back on the hull (hard rain on a car roof): a "wet" envelope fed by cuts/slaps
//   drift   — sideways slide: a second wake voice panned to the outer side
//   impacts — crest slaps (light splashes) and crest cuts (heavy plunges), picked at random
//   sand    — hail/grit drumming from inside the hull + sand hiss + dust storm, plus grit bursts
import { seamless } from './glider.js';

const W = '/audio/water/', S = '/audio/sand/';
const FILES = {
  cushion: W + 'rain-on-pond', rooster: W + 'cruise-ship-wake', churn: W + 'ferry-stern-churn',
  drops: W + 'hard-rain-car-roof',
  sand: S + 'hail-car-interior', sandHiss: S + 'sand-slide-metal', storm: S + 'dust-storm-night',
  // one-shots
  slap1: W + 'splash-drops-glass', slap2: W + 'spatter-single', slap3: W + 'big-water-splash',
  hit1: W + 'heavy-metal-into-river', hit2: W + 'wave-on-ship-side', hit3: W + 'large-object-landing',
  grit1: S + 'burst-pellets-metal', grit2: S + 'burst-sand-slide',
};
const LOOPS = ['cushion', 'rooster', 'churn', 'drops', 'sand', 'sandHiss', 'storm'];
const SLAPS = ['slap1', 'slap2', 'slap3'], HITS = ['hit1', 'hit2', 'hit3'], GRITS = ['grit1', 'grit2'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export async function createWaterSfx(ctx, outMain) {
  const B = {};
  await Promise.all(Object.entries(FILES).map(async ([k, f]) => {
    try { B[k] = await ctx.decodeAudioData(await (await fetch(`${f}.mp3`)).arrayBuffer()); } catch { /* missing file -> silent layer */ }
  }));
  for (const k of LOOPS) if (B[k]) B[k] = seamless(ctx, B[k], 0.4);

  // space: a wide stereo stage + a short open-air reverb
  const out = ctx.createGain(); out.gain.value = 0.85;
  const split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2);
  const dl = ctx.createDelay(0.05), dr = ctx.createDelay(0.05);
  dl.delayTime.value = 0.011; dr.delayTime.value = 0.017;            // Haas: decorrelate the sides
  out.connect(split);
  split.connect(merge, 0, 0); split.connect(merge, 1, 1);
  split.connect(dl, 1); dl.connect(merge, 0, 0);
  split.connect(dr, 0); dr.connect(merge, 0, 1);
  merge.connect(outMain);
  const ir = ctx.createBuffer(2, ctx.sampleRate * 1.4, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.8); }
  const rev = ctx.createConvolver(); rev.buffer = ir;
  const revG = ctx.createGain(); revG.gain.value = 0.18;
  out.connect(rev).connect(revG).connect(outMain);

  const layer = (buf, type, f, pan = 0) => {
    const g = ctx.createGain(); g.gain.value = 0;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = 0.6;
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    const s = ctx.createBufferSource();
    if (buf) { s.buffer = buf; s.loop = true; s.start(0, Math.random() * buf.duration); }
    s.connect(fl).connect(g).connect(p).connect(out);
    return { s, f: fl, g, p };
  };
  const L = {
    cushion: layer(B.cushion, 'highpass', 1200),
    rooster: layer(B.rooster, 'lowpass', 9000, -0.15),
    churn: layer(B.churn, 'lowpass', 2500, 0.15),
    drift: layer(B.rooster, 'highpass', 600),
    drops: layer(B.drops, 'highpass', 500),
    sand: layer(B.sand, 'lowpass', 2800),
    sandHiss: layer(B.sandHiss, 'lowpass', 2200, 0.2),
    storm: layer(B.storm, 'lowpass', 3000, -0.2),
  };
  const shot = (key, gain, rate, pan) => {
    if (!B[key]) return;
    const s = ctx.createBufferSource(); s.buffer = B[key]; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = gain;
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    s.connect(g).connect(p).connect(out); s.start();
  };

  let prevH = null, prevSlope = 0, slapCd = 0, prevCut = 0, wet = 0, gritT = 1;
  return {
    /** s: { speed, agl, salt, aglWater, overWater, submerge, slip, waterH, under } */
    update(s, dt) {
      const t = ctx.currentTime;
      const set = (p, v, tc = 0.08) => p.setTargetAtTime(v, t, tc);
      const on = s.overWater && !s.under ? 1 : 0;
      const near = on * Math.max(0, 1 - s.aglWater / 14);            // 1 at the surface, 0 above 14 m
      const v = Math.min(1, s.speed / 300);
      // cushion sizzle: brighter and louder with speed
      set(L.cushion.g.gain, near * near * (0.04 + 0.15 * v), 0.12);
      set(L.cushion.s.playbackRate, 0.85 + 0.45 * v, 0.2);
      // rooster tail + churn
      const rt = near * near * Math.min(1, s.speed / 160);
      set(L.rooster.g.gain, rt * 0.42, 0.15);
      set(L.rooster.s.playbackRate, 0.85 + 0.35 * v, 0.25);
      const cut = on * Math.min(1, (s.submerge || 0) * 1.5);
      set(L.churn.g.gain, rt * 0.18 + cut * 0.6, 0.06);
      set(L.churn.s.playbackRate, 0.8 + 0.3 * v, 0.2);
      if (cut > 0.15 && prevCut <= 0.15) { shot(pick(HITS), 0.5 + 0.4 * v, 0.85 + Math.random() * 0.2, (Math.random() - 0.5) * 0.4); wet = 1; }
      prevCut = cut;
      // drift: the outer side sprays
      const sl = Math.abs(s.slip || 0);
      set(L.drift.g.gain, near * Math.min(1, Math.max(0, sl - 0.06) * 5) * 0.3, 0.08);
      set(L.drift.p.pan, (s.slip || 0) > 0 ? 0.75 : -0.75, 0.1);
      // drops on the hull: after a cut/slap, plus a light patter when skimming fast and low
      wet = Math.max(wet - dt * 0.6, cut, near * near * v * 0.35);
      set(L.drops.g.gain, wet * 0.28, 0.1);
      // crest slaps: the water height under the hull peaks -> we just passed a crest
      slapCd -= dt;
      if (prevH != null && on && s.aglWater < 6) {
        const slope = s.waterH - prevH;
        if (prevSlope > 0 && slope <= 0 && slapCd <= 0) {
          slapCd = 0.18;
          const k = Math.max(0, 1 - s.aglWater / 6) * (0.35 + 0.65 * v);
          shot(k > 0.7 ? 'slap3' : pick(['slap1', 'slap2']), 0.12 + 0.3 * k, 0.95 + Math.random() * 0.3, (Math.random() < 0.5 ? -1 : 1) * (0.3 + Math.random() * 0.5));
          wet = Math.max(wet, 0.5 * k);
        }
        prevSlope = slope;
      }
      prevH = s.waterH;
      // over land, low: grit drumming on the hull, sand hiss, dust storm; finer over salt
      const land = !s.overWater && !s.under ? Math.max(0, 1 - (s.agl ?? 50) / 25) : 0;
      const sv = Math.min(1.4, s.speed / 200);
      set(L.sand.g.gain, land * (0.07 + 0.28 * Math.min(1, sv)), 0.1);
      set(L.sand.s.playbackRate, 0.75 + 0.5 * sv, 0.2);               // faster = denser hits
      set(L.sand.f.frequency, s.salt ? 3500 : 2600, 0.3);
      set(L.sandHiss.g.gain, land * (0.04 + 0.14 * Math.min(1, sv)), 0.1);
      set(L.storm.g.gain, land * 0.3 * Math.min(1, sv), 0.2);
      gritT -= dt;
      if (land > 0.5 && s.speed > 80 && gritT <= 0) {
        gritT = 0.7 + Math.random() * 1.8;
        shot(pick(GRITS), 0.08 + 0.14 * land * Math.min(1, sv), 0.9 + Math.random() * 0.4, (Math.random() - 0.5) * 1.2);
      }
    },
  };
}
