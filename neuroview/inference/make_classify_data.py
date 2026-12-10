"""Sinh bo du lieu phan loai 2D tu ca benh vien da co mask (ke hoach cua thay).

Y tuong: model phan vung da dinh vi dung khoi u ke ca voi loai u no chua hoc.
Lay chinh mask do cat ra cac lat co u, gan nhan loai u lay tu ten ca ->
duoc bo du lieu co nhan de train classifier, khoi phai khoanh vung thu cong.

Xuat 2 dang cho moi lat:
  full/  anh toan nao   -> classifier hoc them ngu canh (vi tri u trong nao)
  crop/  cat quanh u    -> classifier chi nhin khoi u

    python make_classify_data.py --out ../classify_data

CANH BAO BAO MAT: du lieu sinh ra VAN LA du lieu benh nhan. Chi giu tren may
local, khong dua len server dung chung, khong commit vao git.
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

# Nhan loai u lay tu chan doan benh vien (ten file zip goc)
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
MIN_AREA = 50    # nguong tuyet doi: duoi muc nay chi la vai diem anh nhieu
MIN_FRAC = 0.25  # nguong tuong doi: lat phai dat >=25% dien tich lat lon nhat cua ca do.
                 # Khong co nguong nay thi cac lat dau/cuoi — noi mask chi cham ria u,
                 # hoac cho mask phu bi ve rong — cho ra anh khong thay u, day nhieu
                 # cho classifier. Kiem tra bang mat cho thay day la loi nang nhat.
MARGIN = 16      # le mm quanh u khi cat
SIZE = 224


RGB_MODS = ("t1c", "t2f", "t2w")  # R = bat thuoc, G = phu/FLAIR, B = cau truc


def to_u8(sl: np.ndarray) -> np.ndarray:
    """Cua so theo phan vi roi doi sang 8-bit."""
    v = sl[sl > 0]
    lo, hi = (float(np.percentile(v, 1)), float(np.percentile(v, 99))) if v.size else (0.0, 1.0)
    if hi <= lo:
        hi = lo + 1.0
    return (np.clip((sl - lo) / (hi - lo), 0, 1) * 255).astype(np.uint8)


def to_img(slices: list[np.ndarray]) -> Image.Image:
    """Mot chuoi -> anh xam; ba chuoi -> ghep thanh 3 kenh mau.

    Ly do phai ghep: u do thap khong bat thuoc thi VO HINH tren T1c. Ca Glioma_1 co
    ET = 0.00 ml, anh T1c cua no khong nhin thay u dau ca — chi dung T1c se sinh ra
    anh gan nhu trang tron nhung mang nhan 'glioma', day classifier hoc sai. Ghep
    FLAIR vao kenh G thi u nao cung hien it nhat mot kenh. Anh 3 kenh cung dung
    duoc thang voi backbone ImageNet ma khong phai nhan doi kenh xam.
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
