#!/usr/bin/env python3
"""Remove the game's music from a screen recording, keeping engine / water / impacts (the SFX stem).

The game plays a known track from public/music, so we can subtract it: find where the track sits in the
recording (cross-correlation, fractional drift), then per 43 ms block fit a least-squares gain (the music
bus gain changes with "flow") and subtract. Typical result: music correlation 0.88 -> 0.06.

  python3 tools/video/sep_music.py REC.mov public/music/sky-exploration-theme.mp3 OUT.wav [--from S --to S]

Needs ffmpeg and numpy. Only the span where this track actually plays is processed (auto-detected unless
--from/--to are given); elsewhere the recording is copied as is.
"""
import argparse, subprocess, wave
import numpy as np

SR = 48000


def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-vn', '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)


def locate(rec, mus, t, span=3.0):
    """Music time that matches recording time t (or None), plus the match strength."""
    seg = rec[int(t * SR):int((t + span) * SR)].mean(1)
    m = mus.mean(1)
    n = len(m) + len(seg); N = 1 << (n - 1).bit_length()
    c = np.fft.irfft(np.fft.rfft(m, N) * np.conj(np.fft.rfft(seg, N)), N)[:len(m) - len(seg)]
    e = np.sqrt(np.convolve(m * m, np.ones(len(seg)), 'valid'))[:len(c)] + 1e-9
    r = c / e / (np.linalg.norm(seg) + 1e-9)
    i = int(np.argmax(r))
    return i / SR, float(r[i])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('rec'); ap.add_argument('music'); ap.add_argument('out')
    ap.add_argument('--from', dest='t0', type=float); ap.add_argument('--to', dest='t1', type=float)
    a = ap.parse_args()
    rec, mus = decode(a.rec), decode(a.music)
    dur = len(rec) / SR
    # sample the recording every 5 s: where the track is found, its offset (rec time - music time)
    pts = []
    for t in np.arange(1, dur - 4, 5.0):
        mt, k = locate(rec, mus, t)
        if k > 0.35: pts.append((t, t - mt))
    if not pts: raise SystemExit('this track is not in the recording')
    offs = np.array(pts)
    med = np.median(offs[:, 1]); keep = offs[np.abs(offs[:, 1] - med) < 0.05]   # one continuous play-through
    drift, off0 = np.polyfit(keep[:, 0], keep[:, 1], 1) if len(keep) > 1 else (0.0, keep[0, 1])
    t0 = a.t0 if a.t0 is not None else max(0.0, keep[0, 0] - 5)
    t1 = a.t1 if a.t1 is not None else min(dur, keep[-1, 0] + 8)
    print(f'track at offset {off0:.4f}s (drift {drift:.2e} s/s), processing {t0:.1f}–{t1:.1f}s')

    out = rec.copy()
    B = 2048; H = B // 2; w = np.hanning(B)
    i0, i1 = int(t0 * SR), min(int(t1 * SR), len(rec) - B)
    n = np.arange(len(rec)); tpos = n / SR
    mpos = (tpos - (off0 + drift * tpos)) * SR
    kept = total = 0.0
    for ch in range(2):
        m = np.interp(mpos, np.arange(len(mus)), mus[:, ch], left=0, right=0)
        x = rec[:, ch]; y = np.zeros_like(x); norm = np.zeros_like(x)
        for s in range(i0, i1, H):
            xb = x[s:s + B] * w; mb = m[s:s + B] * w
            mm = (mb * mb).sum()
            g = max(0.0, (xb * mb).sum() / mm) if mm > 1e-9 else 0.0
            y[s:s + B] += (xb - g * mb) * w; norm[s:s + B] += w * w
        seg = slice(i0, i1)
        res = np.where(norm[seg] > 1e-6, y[seg] / np.maximum(norm[seg], 1e-6), x[seg])
        total += (x[seg] ** 2).sum(); kept += (res ** 2).sum()
        out[seg, ch] = res
    print(f'energy kept {kept / total * 100:.1f}% (music removed ~{100 - kept / total * 100:.1f}%)')
    o = np.clip(out, -1, 1)
    with wave.open(a.out, 'wb') as f:
        f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR)
        f.writeframes((o * 32767).astype('<i2').tobytes())


if __name__ == '__main__':
    main()
