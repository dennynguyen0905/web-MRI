"""Ve bieu tuong cho phan mem — mot lat cat nao co khoi u.

    python desktop/tao_bieu_tuong.py

Ve bang code chu khong lay anh tren mang: bieu tuong di kem ban cai phat cho
benh vien, dung anh khong ro giay phep la rac roi ve sau.
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

RA = Path(__file__).resolve().parent / "bieu_tuong.ico"

NEN = (11, 18, 32, 255)        # xanh than gan den, hop voi giao dien toi
VIEN = (110, 168, 255, 255)    # xanh nhat — duong vien so nao
TRONG = (38, 62, 104, 255)     # long nao
U = (255, 70, 60, 255)         # khoi u


def ve(canh: int) -> Image.Image:
    # Ve o kich thuoc gap 4 roi thu nho lai: bieu tuong 16 px ma ve thang thi
    # duong vien rang cua.
    s = canh * 4
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=NEN)

    le = s * 0.17
    hop = [le, le * 1.15, s - le, s - le * 0.85]
    d.ellipse(hop, fill=TRONG, outline=VIEN, width=max(2, int(s * 0.035)))

    # Ranh giua hai ban cau
    d.line([s / 2, hop[1] + s * 0.06, s / 2, hop[3] - s * 0.06],
           fill=VIEN, width=max(2, int(s * 0.022)))

    # Khoi u lech sang mot ben — de nhin ra ngay day la anh benh ly
    r = s * 0.115
    cx, cy = s * 0.635, s * 0.44
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=U)

    return im.resize((canh, canh), Image.LANCZOS)


def main() -> int:
    canh = [16, 24, 32, 48, 64, 128, 256]
    anh = [ve(c) for c in canh]
    anh[-1].save(RA, format="ICO", sizes=[(c, c) for c in canh])
    print(f"da ghi {RA}  ({RA.stat().st_size / 1024:.1f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
