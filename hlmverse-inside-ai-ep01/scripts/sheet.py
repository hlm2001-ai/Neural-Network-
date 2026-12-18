# contact sheet of QA stills: python3 scripts/sheet.py out/sheet.jpg f0020 f0120 ...
import sys
from PIL import Image, ImageDraw
out = sys.argv[1]
names = sys.argv[2:]
ims = [Image.open(f'out/stills/{n}.jpg') for n in names]
w, h = ims[0].size
cols = min(len(ims), 4)
rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (cols * w + (cols - 1) * 6, rows * h + (rows - 1) * 6), (40, 40, 40))
d = ImageDraw.Draw(sheet)
for i, (n, im) in enumerate(zip(names, ims)):
    x, y = (i % cols) * (w + 6), (i // cols) * (h + 6)
    sheet.paste(im, (x, y))
    d.text((x + 8, y + 8), n, fill=(255, 80, 80))
sheet.save(out, quality=88)
