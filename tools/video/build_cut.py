#!/usr/bin/env python3
"""GliderX social cut: gameplay clips cut on the music's downbeats, SFX stems with the game music removed,
one continuous music bed, an end card. Outputs 16:9 and 9:16 (52.8 s).

  WORK=<project dir> python3 tools/video/build_cut.py [h] [v]

<project dir> holds the inputs (recordings are large and stay out of git):
  src/rec-<id>.mov       screen recordings (macOS, 3350 px wide, 120 fps)
  stems/sfx-<id>.wav     music-subtracted SFX stems, made by tools/video/sep_music.py
  audio/music.mp3        the bed: public/music/sky-exploration-theme.mp3
beats.json (downbeats of that track, from nd-video-studio scripts/beat_map.py) sits next to this script.
Edit list and its reasoning: docs/reports/2026-12-08-social-cut.md
"""
import json, subprocess, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
BEATS = os.path.join(HERE, 'beats.json')
os.chdir(os.environ.get('WORK') or sys.exit('set WORK=<project dir>'))
FONT = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
FPS = 60
M0 = 26.45                      # music offset: video t=0 sits on this downbeat; the drop (39.0) lands in the mega-boost clip
db = [t - M0 for t in json.load(open(BEATS))['downbeats'] if t >= M0 - 0.01]

# (source, source start, bars, caption)
EDL = [
    ('0514', 3.5, 2, ''),
    ('0514', 12.0, 1, ''),
    ('0514', 17.3, 2, ''),
    ('0514', 53.0, 3, ''),
    ('0459', 18.0, 3, ''),
    ('0514', 68.0, 3, ''),
    ('0514', 185.0, 2, ''),
    ('0514', 200.0, 2, ''),
    ('0514', 227.0, 2, ''),
    ('0514', 80.0, 2, None),    # end card
]
SRC = {'0514': ('src/rec-0514.mov', 3350, 2164, 'stems/sfx-0514.wav'),
       '0459': ('src/rec-0459.mov', 3350, 1928, 'stems/sfx-0459.wav')}

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: print(r.stderr[-2000:]); sys.exit(1)

def esc(s): return s.replace('\\', '\\\\').replace(':', '\\:').replace("'", "’").replace('%', '\\%')

def clip_filter(src, fmt, dur, cap):
    _, W, H, _ = SRC[src]
    if fmt == 'h':   # 16:9: drop the browser bar on top, keep the frame wide
        ch = int(W * 9 / 16) // 2 * 2; y = max(0, (H - ch) // 2 + (40 if H > 2000 else 0))
        crop = f'crop={W}:{ch}:0:{y},scale=1920:1080:flags=lanczos'; OW, OH, fs = 1920, 1080, 74
    else:            # 9:16: centre crop around the ship
        cw = int(H * 9 / 16) // 2 * 2
        crop = f'crop={cw}:{H - 60}:{(W - cw) // 2}:60,scale=1080:1920:flags=lanczos'; OW, OH, fs = 1080, 1920, 66
    f = [crop, f'fps={FPS}']
    if cap is None:   # end card: darken and title
        f.append(f"drawbox=0:0:iw:ih:black@0.55:t=fill:enable='gte(t,0.3)'")
        lines = [('GLIDERX', fs * 2.6, -2.0), ('WATER RIFT · ВОДЯНОЙ РАЗЛОМ', fs * 0.75, -0.4),
                 ('играть: gliderx.neuraldeep.ru', fs * 0.85, 1.1), ('код открыт: github.com/vakovalskii/gliderx', fs * 0.62, 2.2)]
        for txt, size, dy in lines:
            f.append(f"drawtext=fontfile='{FONT}':text='{esc(txt)}':fontsize={int(size)}:fontcolor=white:"
                     f"x=(w-text_w)/2:y=h/2+{dy}*{fs}-text_h/2:alpha='min(1,max(0,(t-0.4)/0.5))'")
    elif cap:
        # vertical: captions sit high in the sky (the ship is in the lower third) and long ones break at ' · '
        lines = cap.split(' · ') if fmt == 'v' else [cap]
        y0 = 0.80 if fmt == 'h' else 0.20
        for k, line in enumerate(lines):
            f.append(f"drawtext=fontfile='{FONT}':text='{esc(line)}':fontsize={fs}:fontcolor=white:borderw=4:bordercolor=black@0.55:"
                     f"x=(w-text_w)/2:y=h*{y0}+{k}*{int(fs * 1.25)}:alpha='min(1,max(0,(t-0.15)/0.3))*min(1,max(0,({dur}-0.25-t)/0.3))'")
    return ','.join(f)

def build(fmt):
    os.makedirs('renders/parts', exist_ok=True)
    parts, t = [], 0.0
    sfx_parts = []
    bar_i = 0
    for i, (src, ss, bars, cap) in enumerate(EDL):
        a, b = db[bar_i], db[bar_i + bars]; dur = round(b - a, 3); bar_i += bars
        path, *_ , stem = SRC[src]
        out = f'renders/parts/{fmt}-{i:02d}.mp4'
        run(['ffmpeg', '-v', 'error', '-y', '-ss', str(ss), '-t', str(dur), '-i', path, '-an',
             '-vf', clip_filter(src, fmt, dur, cap), '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', out])
        parts.append(out); sfx_parts.append((stem, ss, dur))
        print(f'{fmt} clip {i}: {src} {ss:.1f}s +{dur:.2f}s  [{a:.2f}–{b:.2f}]  {cap or ""}', flush=True)
    total = db[bar_i]
    with open(f'renders/parts/{fmt}.txt', 'w') as fl:
        fl.writelines(f"file '{os.path.basename(p)}'\n" for p in parts)
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', f'renders/parts/{fmt}.txt', '-c', 'copy', f'renders/parts/{fmt}-video.mp4'])
    return total, sfx_parts

def build_audio(total, sfx_parts):
    if os.path.exists('renders/parts/mix.wav'): return
    ins, fl = [], []
    for k, (stem, ss, dur) in enumerate(sfx_parts):
        ins += ['-ss', str(ss), '-t', str(dur), '-i', stem]
        fl.append(f'[{k}:a]aresample=48000,afade=t=in:d=0.03,afade=t=out:st={dur - 0.04}:d=0.04[s{k}]')
    n = len(sfx_parts)
    ins += ['-ss', str(M0), '-t', str(total), '-i', 'audio/music.mp3']
    fl.append(''.join(f'[s{k}]' for k in range(n)) + f'concat=n={n}:v=0:a=1,loudnorm=I=-17:TP=-3:LRA=11,aresample=48000[sfx]')
    fl.append(f'[{n}:a]aresample=48000,loudnorm=I=-21:TP=-4,aresample=48000,afade=t=in:d=0.6,afade=t=out:st={total - 3.2}:d=3.2[mus]')
    # music ducks a little under big SFX moments, then a limiter keeps true peak below -1 dBTP
    fl.append('[sfx]asplit[sfx1][sc]')
    fl.append('[mus][sc]sidechaincompress=threshold=0.08:ratio=3:attack=20:release=400[musd]')
    fl.append(f'[sfx1][musd]amix=inputs=2:normalize=0,loudnorm=I=-13:TP=-1.2:LRA=11,aresample=48000,alimiter=limit=0.84:level=false,apad=whole_dur={total}[out]')
    run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(fl), '-map', '[out]', '-t', str(total), '-c:a', 'pcm_s16le', 'renders/parts/mix.wav'])

for fmt in (sys.argv[1:] or ['h', 'v']):
    total, sfx = build(fmt)
    build_audio(total, sfx)
    name = 'gliderx-16x9.mp4' if fmt == 'h' else 'gliderx-9x16.mp4'
    run(['ffmpeg', '-v', 'error', '-y', '-i', f'renders/parts/{fmt}-video.mp4', '-i', 'renders/parts/mix.wav', '-map', '0:v', '-map', '1:a',
         '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart',
         '-shortest', f'renders/{name}'])
    print('->', f'renders/{name}', f'{total:.1f}s')
