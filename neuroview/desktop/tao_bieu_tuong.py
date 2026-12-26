"""Vẽ biểu tượng cho phần mềm — một lát cắt não có khối u.

    python desktop/tao_bieu_tuong.py

Vẽ bằng code chứ không lấy ảnh trên mạng: biểu tượng đi kèm bản cài phát cho
bệnh viện, dùng ảnh không rõ giấy phép là rắc rối về sau.
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

RA = Path(__file__).resolve().parent / "bieu_tuong.ico"

NEN = (11, 18, 32, 255)        # xanh than gần đen, hợp với giao diện tối
VIEN = (110, 168, 255, 255)    # xanh nhạt — đường viền sọ não
TRONG = (38, 62, 104, 255)     # lòng não
U = (255, 70, 60, 255)         # khối u


def ve(canh: int) -> Image.Image:
    # Vẽ ở kích thước gấp 4 rồi thu nhỏ lại: biểu tượng 16 px mà vẽ thẳng thì
    # đường viền răng cưa.
    s = canh * 4
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=NEN)

    le = s * 0.17
    hop = [le, le * 1.15, s - le, s - le * 0.85]
    d.ellipse(hop, fill=TRONG, outline=VIEN, width=max(2, int(s * 0.035)))

    # Rãnh giữa hai bán cầu
    d.line([s / 2, hop[1] + s * 0.06, s / 2, hop[3] - s * 0.06],
           fill=VIEN, width=max(2, int(s * 0.022)))

    # Khối u lệch sang một bên — để nhìn ra ngay đây là ảnh bệnh lý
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
