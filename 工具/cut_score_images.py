#!/usr/bin/env python3
"""把老師生好的評分對照圖（評01.png…，一張裡有 2 或 3 格）裁成一格一張，放進 教案/圖/{單元}/評分/。
用法：python 工具/cut_score_images.py 樂樂棒球 "C:/…/評分圖"      需要 Pillow（只在老師或維護者的電腦執行，網站建置不需要）
也接受已經分開的圖（評01a.png、評01b.png）。裁完請看 檢查.jpg 確認沒有切到人。"""
import json, sys, pathlib
from PIL import Image, ImageOps, ImageDraw
ROOT = pathlib.Path(__file__).resolve().parent.parent
unit, src = sys.argv[1], pathlib.Path(sys.argv[2])
cfg = json.load(open(ROOT / "工具" / f"評分圖_{unit}.json", encoding="utf8"))
out = ROOT / "教案" / "圖" / unit / "評分"; out.mkdir(parents=True, exist_ok=True)
EXT = (".png", ".jpg", ".jpeg", ".webp")
def white_cols(im):                                  # 每一直行的「白色比例」
    g = im.convert("L").resize((im.width, 100)); px = g.load()
    return [sum(px[x, y] > 244 for y in range(100)) / 100 for x in range(g.width)]
def cut(im, n):
    w, wc, xs = im.width, white_cols(im), [0]
    for i in range(1, n):                            # 在等分點左右 7% 內找最白的一段，取中間
        c = w * i // n; r = range(int(c - w * .07), int(c + w * .07)); best = max(wc[x] for x in r)
        run = [x for x in r if wc[x] >= best - .005]; xs.append(min(run, key=lambda x: abs(x - c)) if best < .97 else run[len(run) // 2])
    xs.append(w); return [im.crop((xs[i], 0, xs[i + 1], im.height)) for i in range(n)]
def save(im, name):
    im = im.convert("RGB"); bg = Image.new("RGB", im.size, "white")
    from PIL import ImageChops
    box = ImageChops.difference(im, bg).convert("L").point(lambda v: 255 if v > 18 else 0).getbbox()   # 去掉四周白邊
    if box: im = im.crop(box)
    im = ImageOps.pad(im, (560, 560), color="white", method=Image.LANCZOS); im.save(out / f"{name}.jpg", quality=84, optimize=True); return im
done, miss, sheet = [], [], []
files = {f.stem: f for f in src.iterdir() if f.suffix.lower() in EXT}
for k, v in cfg.items():
    n = len(v["格"]); ids = [k + "abc"[i] for i in range(n)]
    if k in files: pics = cut(Image.open(files[k]).convert("RGB"), n)
    elif all(i in files for i in ids): pics = [Image.open(files[i]) for i in ids]
    else: miss.append(k); continue
    sheet.append((k, v, [save(p, i) for p, i in zip(pics, ids)])); done.append(k)
if sheet:
    S = 240; im = Image.new("RGB", (S * 3 + 20, (S + 10) * len(sheet)), "white"); d = ImageDraw.Draw(im)
    for r, (k, v, ps) in enumerate(sheet):
        for c, p in enumerate(ps): im.paste(p.resize((S, S)), (c * (S + 10), r * (S + 10))); d.rectangle((c * (S + 10), r * (S + 10), c * (S + 10) + S - 1, r * (S + 10) + S - 1), outline="red")
    im.save(src / "檢查.jpg", quality=85)
extra = [s for s in files if s[:3] not in cfg and s not in ("檢查", "風格參考")]
print("已處理", len(done), "張：", "、".join(done)); print("還沒有：", "、".join(miss) or "無")
if extra: print("檔名對不上、沒有使用：", "、".join(extra))
