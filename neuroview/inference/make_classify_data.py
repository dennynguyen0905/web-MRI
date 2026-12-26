"""Sinh bộ dữ liệu phân loại 2D từ ca bệnh viện đã có mask (kế hoạch của thầy).

Ý tưởng: model phân vùng đã định vị đúng khối u kể cả với loại u nó chưa học.
Lấy chính mask đó cắt ra các lát có u, gán nhãn loại u lấy từ tên ca ->
được bộ dữ liệu có nhãn để train classifier, khỏi phải khoanh vùng thủ công.

Xuất 2 dạng cho mỗi lát:
  full/  ảnh toàn não   -> classifier học thêm ngữ cảnh (vị trí u trong não)
  crop/  cắt quanh u    -> classifier chỉ nhìn khối u

    python make_classify_data.py --out ../classify_data

CẢNH BÁO BẢO MẬT: dữ liệu sinh ra VẪN LÀ dữ liệu bệnh nhân. Chỉ giữ trên máy
local, không đưa lên server dùng chung, không commit vào git.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import nibabel as nib
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "hospital_work"

# Nhãn loại u lấy từ chẩn đoán bệnh viện (tên file zip gốc)
LABELS = {
    "Glioblastoma_1": "glioblastoma",
    "Glioma_1": "glioma",
    "Adenoma_1": "macroadenoma",
    "Macroadenoma_1": "macroadenoma",
    "Meningoma_1": "meningioma",
    "Meningoma_2": "meningioma",
    "Carvenoma": "cavernoma",
    "Hemangioblastoma_1": "hemangioblastoma",
}
MIN_AREA = 50    # ngưỡng tuyệt đối: dưới mức này chỉ là vài điểm ảnh nhiễu
MIN_FRAC = 0.25  # ngưỡng tương đối: lát phải đạt >=25% diện tích lát lớn nhất của ca đó.
                 # Không có ngưỡng này thì các lát đầu/cuối — nơi mask chỉ chạm rìa u,
                 # hoặc chỗ mask phù bị vẽ rộng — cho ra ảnh không thấy u, dạy nhiễu
                 # cho classifier. Kiểm tra bằng mắt cho thấy đây là lỗi nặng nhất.
MARGIN = 16      # lề mm quanh u khi cắt
SIZE = 224


RGB_MODS = ("t1c", "t2f", "t2w")  # R = bắt thuốc, G = phù/FLAIR, B = cấu trúc


def to_u8(sl: np.ndarray) -> np.ndarray:
    """Cửa sổ theo phân vị rồi đổi sang 8-bit."""
    v = sl[sl > 0]
    lo, hi = (float(np.percentile(v, 1)), float(np.percentile(v, 99))) if v.size else (0.0, 1.0)
    if hi <= lo:
        hi = lo + 1.0
    return (np.clip((sl - lo) / (hi - lo), 0, 1) * 255).astype(np.uint8)


def to_img(slices: list[np.ndarray]) -> Image.Image:
    """Một chuỗi -> ảnh xám; ba chuỗi -> ghép thành 3 kênh màu.

    Lý do phải ghép: u độ thấp không bắt thuốc thì VÔ HÌNH trên T1c. Ca Glioma_1 có
    ET = 0.00 ml, ảnh T1c của nó không nhìn thấy u đâu cả — chỉ dùng T1c sẽ sinh ra
    ảnh gần như trắng trơn nhưng mang nhãn 'glioma', dạy classifier học sai. Ghép
    FLAIR vào kênh G thì u nào cũng hiện ít nhất một kênh. Ảnh 3 kênh cũng dùng
    được thẳng với backbone ImageNet mà không phải nhân đôi kênh xám.
    """
    if len(slices) == 1:
        return Image.fromarray(to_u8(slices[0]))
    return Image.fromarray(np.stack([to_u8(s) for s in slices], axis=-1))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=ROOT / "classify_data")
    ap.add_argument("--mod", default=None,
                    help="chi dung MOT chuoi (t1c/t2f/t1n/t2w). Mac dinh: ghep RGB 3 chuoi")
    args = ap.parse_args()
    mods = [args.mod] if args.mod else list(RGB_MODS)
    print(f"Kenh anh: {' + '.join(mods)}\n")

    stats, manifest = [], []
    for case, label in sorted(LABELS.items()):
        d = WORK / case
        segf = d / f"{case}-seg.nii.gz"
        if not segf.exists():
            print(f"{case:<20} BO QUA — chua co mask")
            continue

        seg = np.asanyarray(nib.load(str(segf)).dataobj).astype(np.uint8) > 0
        vols = [np.asanyarray(nib.load(str(d / f"{case}-{m}.nii.gz")).dataobj,
                              dtype=np.float32) for m in mods]
        areas = seg.sum(axis=(0, 1))
        thr = max(MIN_AREA, MIN_FRAC * areas.max())
        zs = np.where(areas >= thr)[0]
        if zs.size == 0:
            print(f"{case:<20} BO QUA — khong lat nao co u >= {MIN_AREA} diem anh")
            stats.append((case, label, 0))
            continue

        for sub in ("full", "crop"):
            (args.out / sub / label).mkdir(parents=True, exist_ok=True)

        for z in zs:
            m = seg[:, :, z]
            img = to_img([np.rot90(v[:, :, z]) for v in vols])
            name = f"{case}_z{z:03d}.png"
            img.resize((SIZE, SIZE), Image.BILINEAR).save(args.out / "full" / label / name)

            ys, xs = np.where(np.rot90(m))
            y0, y1 = max(0, ys.min() - MARGIN), min(img.height, ys.max() + MARGIN + 1)
            x0, x1 = max(0, xs.min() - MARGIN), min(img.width, xs.max() + MARGIN + 1)
            img.crop((x0, y0, x1, y1)).resize((SIZE, SIZE), Image.BILINEAR) \
               .save(args.out / "crop" / label / name)

            manifest.append({"case": case, "label": label, "z": int(z),
                             "area_px": int(areas[z]), "file": name})

        print(f"{case:<20} {label:<18} {len(zs):>4} lat  (z {zs.min()}-{zs.max()})")
        stats.append((case, label, len(zs)))

    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "manifest.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")

    print("\n" + "=" * 58)
    print("TONG HOP THEO LOP")
    print("=" * 58)
    by_label: dict[str, list] = {}
    for case, label, n in stats:
        by_label.setdefault(label, []).append((case, n))
    for label in sorted(by_label):
        items = by_label[label]
        total = sum(n for _, n in items)
        print(f"  {label:<18} {total:>5} lat  tu {len(items)} ca "
              f"({', '.join(c for c, _ in items)})")
    print(f"\n  TONG {sum(n for _, _, n in stats)} lat")
    print(f"\nDa ghi: {args.out}")
    print("LUU Y: tach train/test theo CA, khong theo lat — cac lat cung mot ca "
          "giong nhau nen tron lan se lam accuracy ao cao.")


if __name__ == "__main__":
    main()
