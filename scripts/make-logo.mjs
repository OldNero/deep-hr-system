// Generates the Deep HR System brand mark at web/public/logo.png.
// Pure Pillow via the bundled Python runtime; run with: node scripts/make-logo.mjs
import { spawnSync } from 'node:child_process';

const python = process.env.DSH_PYTHON || 'python';
const script = String.raw`
from PIL import Image, ImageDraw, ImageFont
import sys

DARK = (20, 24, 31, 255)
RED = (185, 28, 43, 255)
GREY = (128, 136, 150, 255)
SCALE = 3  # supersample, then downscale for clean edges

def font(path, size):
    return ImageFont.truetype(path, size)

bold = 'C:/Windows/Fonts/segoeuib.ttf'
semibold = 'C:/Windows/Fonts/seguisb.ttf'

F_BIG = 168 * SCALE
F_SMALL = 54 * SCALE

f_big = font(bold, F_BIG)
f_small = font(semibold, F_SMALL)

def width(text, f, tracking=0):
    # getlength() is the layout advance, which is what we actually need.
    if not tracking:
        return f.getlength(text)
    total = 0
    for i, ch in enumerate(text):
        total += f.getlength(ch)
        if i < len(text) - 1:
            total += tracking
    return total

def draw_tracked(d, xy, text, f, fill, tracking):
    x, y = xy
    for ch in text:
        d.text((x, y), ch, font=f, fill=fill)
        x += f.getlength(ch) + tracking

TRACK_SMALL = 14 * SCALE
GAP = 20 * SCALE
PAD = 18 * SCALE

w_deep = width('DEEP', f_big)
w_hr = width('HR', f_big)
w_sys = width('SYSTEM', f_small, TRACK_SMALL)

row2_w = w_hr + GAP + w_sys
content_w = max(w_deep, row2_w)

# Vertical metrics. PIL positions text from the top of the ascender line, so a
# shared baseline is y + ascent; the small text is offset up by its own ascent.
asc, desc = f_big.getmetrics()
sys_asc, sys_desc = f_small.getmetrics()

row1_h = asc + desc
line_gap = 4 * SCALE

canvas_w = int(content_w) + PAD * 2
canvas_h = row1_h + line_gap + row1_h + PAD * 2

img = Image.new('RGBA', (canvas_w, canvas_h), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# Row 1: DEEP, aligned to the inline start of row 2.
y1 = PAD
d.text((PAD, y1), 'DEEP', font=f_big, fill=DARK)

# Row 2: HR (red) + SYSTEM (grey, tracked) sharing row 1's baseline.
y2 = PAD + row1_h + line_gap
d.text((PAD, y2), 'HR', font=f_big, fill=RED)

baseline2 = y2 + asc
sys_y = baseline2 - sys_asc
draw_tracked(d, (PAD + w_hr + GAP, sys_y), 'SYSTEM', f_small, GREY, TRACK_SMALL)

# Trim fully transparent edges, re-add a uniform margin, then downscale.
bbox = img.getbbox()
img = img.crop(bbox)
MARGIN = 10 * SCALE
padded = Image.new('RGBA', (img.width + MARGIN * 2, img.height + MARGIN * 2), (0, 0, 0, 0))
padded.paste(img, (MARGIN, MARGIN))
img = padded
final_w = max(1, round(img.width / SCALE))
final_h = max(1, round(img.height / SCALE))
img = img.resize((final_w, final_h), Image.LANCZOS)
out = sys.argv[1]
img.save(out, 'PNG', optimize=True)
print(f'{out} {final_w}x{final_h}')
`;

const out = process.argv[2] || 'web/public/logo.png';
const r = spawnSync(python, ['-c', script, out], { stdio: 'inherit' });
process.exit(r.status ?? 1);
