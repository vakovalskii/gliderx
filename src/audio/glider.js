// GliderX engine, built from recorded loops (public/audio/engine, credits in THIRD_PARTY_NOTICES.md):
//   whine  — hover-racer whine (two voices, slightly detuned, panned): pitch rises with airspeed and
//            glides slowly toward it -> the drawn-out sci-fi howl; bends up and back on fly-bys
//   body   — anti-grav hum (hovermobile): the steady core of the ship
//   low    — low engine hum (Kenney): weight underneath, swells on boost
//   idle   — one engine at idle (JC Sounds), fades out with throttle
//   roar   — real afterburner take-off roar: swells with boost, opens up at the top speed and on mega-boost
//   events — power-up sweep on boost, starship fly-bys past rock and on barrel rolls
const DIR = '/audio/engine/';
const FILES = {
  whine: 'racer-whine', body: 'hovermobile', low: 'kenney-engine-low', core: 'jc-near-engine',
  idle: 'jc-vehicle-idle',
  roar: 'jet-takeoff', flyA: 'flyby-starship-a', flyB: 'flyby-starship-b',
};

// mp3 pads silence at both ends: trim it and crossfade the tail into the head for a seamless loop
export function seamless(ctx, buf, fade = 0.25) {
  const ch = buf.numberOfChannels, sr = buf.sampleRate;
  const d0 = buf.getChannelData(0);
  let a = 0, b = d0.length - 1;
  while (a < d0.length && Math.abs(d0[a]) < 1e-4) a++;
  while (b > a && Math.abs(d0[b]) < 1e-4) b--;
  const len = b - a;
  const F = Math.min(Math.floor(fade * sr), Math.floor(len / 3));
  const N = len - F;
  const out = ctx.createBuffer(ch, N, sr);
  for (let c = 0; c < ch; c++) {
    const src = buf.getChannelData(c).subarray(a, b), dst = out.getChannelData(c);
    dst.set(src.subarray(0, N));
    for (let i = 0; i < F; i++) { const t = i / F; dst[i] = src[i] * Math.sqrt(t) + src[N + i] * Math.sqrt(1 - t); }
  }
  return out;
}

export async function createGlider(ctx, out) {
  const B = {};
  await Promise.all(Object.entries(FILES).map(async ([k, f]) => {
    const r = await fetch(`${DIR}${f}.mp3`);
    B[k] = await ctx.decodeAudioData(await r.arrayBuffer());
  }));
  for (const k of ['whine', 'body', 'low', 'idle', 'core', 'roar']) B[k] = seamless(ctx, B[k]);

  const bus = ctx.createGain(); bus.gain.value = 0.9; bus.connect(out);
  // gentle glue so layers read as one machine
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 2.5; comp.attack.value = 0.02; comp.release.value = 0.3;
  comp.connect(bus);

  const loop = (buf, { pan = 0, f = 20000, q = 0.7 } = {}) => {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = f; fl.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0;
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    s.connect(fl).connect(g).connect(p).connect(comp);
    s.start(0, Math.random() * buf.duration);
    return { s, f: fl, g, p };
  };
  const V = {
    core: loop(B.core, { f: 7000 }),               // rich ship-engine bed: the new lead body
    whineL: loop(B.whine, { pan: -0.3, f: 4000 }),
    whineR: loop(B.whine, { pan: 0.3, f: 4000 }),
    body: loop(B.body, { f: 5000 }),
    low: loop(B.low, { f: 900 }),
    idle: loop(B.idle, { pan: -0.1, f: 6000 }),
    roar: loop(B.roar, { f: 1800, q: 0.5 }),      // real afterburner take-off roar: the boost layer (replaces the bubbly 'full' loop)
  };
  V.whineL.s.detune.value = -8; V.whineR.s.detune.value = 8;

  const shot = (buf, gain, rate = 1, pan = 0) => {
    const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = gain;
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    s.connect(g).connect(p).connect(comp); s.start();
  };

  let pitch = 0.7, boostK = 0, swellT = 9, swellK = 0, flyCd = 0;
  return {
    /** speed m/s, th throttle 0..1.6, boost bool, flow 0..1, I intensity 0..1.4, u underwater 0/1, dt */
    update(speed, th, boost, flow, I, u, dt, mega = 0) {
      const t = ctx.currentTime;
      const set = (p, v, tc = 0.1) => p.setTargetAtTime(v, t, tc);
      const v = Math.min(1, speed / 555);                 // 0 .. 2000 km/h
      boostK += ((boost ? 1 : 0) - boostK) * (1 - Math.exp(-2.5 * dt));
      // the last stretch to 2000 km/h: the engine audibly strains (otherwise max boost sounds like any boost)
      let top = Math.min(1, Math.max(0, (speed / 555 - 0.72) / 0.28)); top = top * top * (3 - 2 * top);
      // the whine glides toward its target slowly: that lag is what makes it drawn-out
      const want = 0.62 + 1.05 * Math.pow(v, 0.8) + 0.12 * boostK + 0.05 * flow + 0.18 * top + 0.3 * mega;
      pitch += (want - pitch) * (1 - Math.exp(-dt / 0.6));
      swellT += dt;
      // fly-by bend: up ~4 semitones fast, then a long fall below the base
      const env = swellT < 0.2 ? swellT / 0.2 : Math.max(-0.4, 1 - (swellT - 0.2) / 0.9);
      const bend = swellT < 2 ? Math.pow(2, (env * 4 * swellK) / 12) : 1;
      const dry = 1 - 0.6 * u;
      for (const w of [V.whineL, V.whineR]) {
        set(w.s.playbackRate, pitch * bend, 0.05);
        set(w.f.frequency, 1200 + 4500 * v + 2000 * boostK + 3000 * mega, 0.15);
        set(w.g.gain, 0.45 * (0.1 + 0.3 * v + 0.12 * I + 0.4 * mega) * (swellT < 2 ? 1 + 0.6 * swellK * Math.max(0, env) : 1) * (1 - 0.85 * u), 0.12);
      }
      set(V.core.s.playbackRate, 0.8 + 0.5 * v + 0.1 * boostK + 0.12 * top + 0.25 * mega, 0.4);
      set(V.core.g.gain, (0.38 + 0.2 * Math.min(1, th) + 0.2 * mega) * dry, 0.2);
      set(V.body.s.playbackRate, 0.82 + 0.45 * v + 0.08 * boostK, 0.3);
      set(V.body.g.gain, (0.16 + 0.06 * Math.min(1, th)) * dry, 0.2);
      set(V.low.s.playbackRate, 0.85 + 0.25 * v, 0.3);
      set(V.low.g.gain, (0.18 + 0.25 * boostK + 0.15 * top + 0.08 * I + 0.35 * mega) * dry, 0.2);
      // thrust: idle <-> full crossfade with throttle
      let x = Math.min(1, Math.max(0, (th - 0.45) / 0.9)); x = x * x * (3 - 2 * x);
      const tr = 0.9 + 0.35 * v;
      set(V.idle.s.playbackRate, tr, 0.25);
      set(V.idle.g.gain, Math.cos(x * Math.PI / 2) * 0.18 * dry, 0.3);
      // boost: a deep afterburner roar swells in slowly and opens up brighter with speed
      set(V.roar.g.gain, (0.05 * x + 0.4 * boostK + 0.3 * top * boostK + 0.35 * mega) * dry, 0.35);
      set(V.roar.f.frequency, 900 + 1800 * boostK * (0.5 + 0.5 * v) + 2200 * top + 2500 * mega, 0.4);
      set(V.roar.s.playbackRate, 0.85 + 0.2 * v + 0.15 * mega, 0.5);
      flyCd -= dt;
    },
    /** something passed close (wall, roll, boost): bend the whine and maybe play a fly-by */
    swell(k = 1, pan = 0, flyby = true) {
      swellT = 0; swellK = Math.min(1, k);
      if (flyby && flyCd <= 0) { flyCd = 1.6; shot(Math.random() < 0.5 ? B.flyA : B.flyB, 0.5 * k, 0.9 + Math.random() * 0.2, pan); }
    },
    boost() { this.swell(0.5, 0, false); },   // no cartoon power-up sweep: the roar layer carries the boost
  };
}
