"""Sinh sẵn mask AI cho các ca demo, kèm số liệu đối chiếu với nhãn chuẩn.

Vì sao cần: máy chủ trên AWS là t3.small 1,9 GB RAM. Đo thử chạy model bằng CPU
trên chính máy này: **80 giây và đỉnh 2,68 GB RAM** -> không vừa. Mà trên bản web
thì model chỉ có thể chạy được đúng mấy ca demo BraTS (ảnh DICOM thô của bệnh viện
không đủ 4 chuỗi), tức là kết quả LUÔN LÀ những con số cố định đó.

Nên: chạy model thật ở đây (GPU), lưu kết quả thành *-seg-ai.nii.gz kèm một file
JSON ghi rõ chạy trên máy gì, hết bao lâu, Dice bao nhiêu. Web sẽ trả kết quả này
ngay lập tức và **nói rõ là mask dựng sẵn**, không giả vờ đang tính.

    python inference/make_demo_masks.py                  # các ca trong bundle
    python inference/make_demo_masks.py --all            # mọi ca có đủ 4 chuỗi
"""
from __future__ import annotations

import argparse
import json
import platform
import time
from pathlib import Path

import nibabel as nib
import numpy as np
import torch

from infer_brats import build_model, find_modalities, load_case, predict, to_brats_labels

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "viewer" / "data"
MODEL_DIR = ROOT / "Model"

# Đúng danh sách ca trong bundle deploy (xem deploy/build_bundle.ps1)
DEMO = ["BraTS-GLI-01006-000", "BraTS-GLI-01748-000", "BraTS_demo"]

REGIONS = {"WT": [1, 2, 3], "TC": [1, 3], "ET": [3]}


def dice(a: np.ndarray, b: np.ndarray) -> float:
    """Quy ước BraTS: hai bên đều rỗng = 1.0; một bên rỗng = 0.0."""
    sa, sb = int(a.sum()), int(b.sum())
    if sa == 0 and sb == 0:
        return 1.0
    if sa == 0 or sb == 0:
        return 0.0
    return 2.0 * float((a & b).sum()) / (sa + sb)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--roi", default="160,160,128")
    ap.add_argument("--ckpt", default="", help="duong dan checkpoint; bo trong = tu tim")
    ap.add_argument("--data", default="", help="thu muc chua cac ca; bo trong = viewer/data")
    ap.add_argument("--suffix", default="seg-ai", help="duoi ten file mask xuat ra")
    ap.add_argument("--gt-trusted", action="store_true",
                    help="khang dinh file *-seg.nii.gz la NHAN CHUAN do chuyen gia khoanh tay; "
                         "khong bat thi khong bao Dice (xem giai thich trong ma nguon)")
    args = ap.parse_args()

    if args.ckpt:
        ckpt = Path(args.ckpt)
    else:
        ckpt = (sorted(MODEL_DIR.glob("model_epoch*dice*.pt")) or sorted(MODEL_DIR.glob("*.pt")))[-1]
    device = "cuda" if torch.cuda.is_available() else "cpu"
    gpu = torch.cuda.get_device_name(0) if device == "cuda" else platform.processor() or "CPU"
    print(f"model {ckpt.name} tren {gpu}")

    root = Path(args.data) if args.data else DATA
    if args.data or args.all:
        dirs = [d for d in sorted(root.iterdir()) if d.is_dir()]
    else:
        dirs = [root / d for d in DEMO]

    net = build_model(ckpt, device)
    roi = tuple(int(v) for v in args.roi.split(","))
    done = 0
    for cd in dirs:
        if not cd.is_dir():
            print(f"  bo qua {cd.name}: khong co thu muc")
            continue
        try:
            find_modalities(cd)
        except FileNotFoundError:
            print(f"  bo qua {cd.name}: khong du 4 chuoi")
            continue

        t0 = time.time()
        vol, affine, header = load_case(cd)
        seg = to_brats_labels(predict(net, vol, device, roi, 1, 0.5))
        secs = time.time() - t0

        zooms = header.get_zooms()[:3]
        vox_ml = float(np.prod(zooms)) / 1000.0
        out = cd / f"{cd.name}-{args.suffix}.nii.gz"
        img = nib.Nifti1Image(seg, affine)
        img.header.set_zooms(zooms)
        nib.save(img, str(out))

        info = {
            "checkpoint": ckpt.name, "device": device, "gpu": gpu,
            "seconds": round(secs, 1), "roi": list(roi),
            "created": time.strftime("%Y-%m-%d %H:%M"),
            "volumes_ml": {k: round(float(np.isin(seg, v).sum()) * vox_ml, 2)
                           for k, v in REGIONS.items()},
        }

        # KHÔNG báo Dice trừ khi người chạy khẳng định file "-seg.nii.gz" là nhãn chuẩn
        # do chuyên gia khoanh tay (--gt-trusted).
        #
        # Cái bẫy đã dính: các ca demo trong viewer/data KHÔNG có nhãn gốc của BraTS —
        # file "-seg.nii.gz" ở đây chính là kết quả của model chạy từ trước. So với nó
        # sẽ ra một con số trông như Dice nhưng thực chất chỉ là "hai model đồng ý với
        # nhau bao nhiêu", không phải độ chính xác. Đối với cùng model thì ra 1,000.
        # Số liệu độ chính xác thật lấy từ bộ chấm 251 ca fold 0 (inference/eval_*.csv).
        info["ground_truth"] = None
        gt_files = [f for f in cd.glob("*-seg.nii*") if args.suffix not in f.name]
        if gt_files and args.gt_trusted:
            gt = np.asanyarray(nib.load(str(gt_files[0])).dataobj).astype(np.int16)
            gt[gt == 4] = 3
            info["dice"] = {k: round(dice(np.isin(seg, v), np.isin(gt, v)), 4)
                            for k, v in REGIONS.items()}
            info["ground_truth"] = gt_files[0].name
        elif gt_files:
            info["note"] = (f"Co file '{gt_files[0].name}' nhung KHONG duoc coi la nhan chuan "
                            "(khong bat --gt-trusted) -> khong bao Dice.")

        (cd / f"{cd.name}-{args.suffix}.json").write_text(
            json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")

        d = info.get("dice", {})
        ds = "  ".join(f"{k} {v:.3f}" for k, v in d.items()) if d else "(khong co nhan chuan)"
        v = info["volumes_ml"]
        print(f"  {cd.name:24s} {secs:5.1f}s  WT {v['WT']:7.1f} ml  |  Dice {ds}")
        done += 1

    print(f"\nXong {done} ca. File: *-seg-ai.nii.gz + *-seg-ai.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
