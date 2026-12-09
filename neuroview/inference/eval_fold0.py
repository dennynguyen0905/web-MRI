"""Do Dice va IoU tren fold 0 cua BraTS 2023 GLI — dung tap validation luc train.

Giai nen tung ca truc tiep tu zip (khong bung ca 12GB), chay inference, so voi nhan that.
Xuat CSV chi tiet tung ca + bang tong ket WT/TC/ET.

    python eval_fold0.py --ckpt ../Model/model_epoch30_dice0.9017.pt
"""
from __future__ import annotations

import argparse
import csv
import json
import shutil
import tempfile
import time
import zipfile
from pathlib import Path

import nibabel as nib
import numpy as np
import torch

from infer_brats import MODALITIES, build_model, predict

ROOT = Path(__file__).resolve().parents[1]
ZIP = ROOT / "Dataset" / "ASNR-MICCAI-BraTS2023-GLI-Challenge-TrainingData.zip"
DATALIST = ROOT / "brats_auto3dseg" / "datalist_gli.json"
REGIONS = ["WT", "TC", "ET"]


def gt_regions(seg: np.ndarray) -> list[np.ndarray]:
    """Nhan BraTS 1=NCR 2=ED 3=ET -> 3 mask vung chong nhau."""
    return [np.isin(seg, [1, 2, 3]), np.isin(seg, [1, 3]), seg == 3]


def dice_iou(pred: np.ndarray, gt: np.ndarray) -> tuple[float, float]:
    """Quy uoc BraTS: ca hai rong -> 1.0; chi mot ben rong -> 0.0."""
    inter = float(np.logical_and(pred, gt).sum())
    sp, sg = float(pred.sum()), float(gt.sum())
    if sp == 0 and sg == 0:
        return 1.0, 1.0
    if sp == 0 or sg == 0:
        return 0.0, 0.0
    return 2 * inter / (sp + sg), inter / (sp + sg - inter)


def extract_case(zf: zipfile.ZipFile, case_id: str, dest: Path) -> Path:
    """Bung 5 file cua mot ca ra thu muc tam."""
    out = dest / case_id
    out.mkdir(parents=True, exist_ok=True)
    prefix = f"ASNR-MICCAI-BraTS2023-GLI-Challenge-TrainingData/{case_id}/"
    for suffix in [*MODALITIES, "seg"]:
        name = f"{prefix}{case_id}-{suffix}.nii.gz"
        with zf.open(name) as src, open(out / f"{case_id}-{suffix}.nii.gz", "wb") as dst:
            shutil.copyfileobj(src, dst)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ckpt", type=Path, required=True)
    ap.add_argument("--roi", type=int, nargs=3, default=[160, 160, 128])
    ap.add_argument("--limit", type=int, default=0, help="0 = chay het fold 0")
    ap.add_argument("--out", type=Path, default=ROOT / "inference" / "eval_fold0.csv")
    args = ap.parse_args()

    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"Device: {device} | ROI {args.roi}")
    net = build_model(args.ckpt, device)

    cases = [x for x in json.load(open(DATALIST))["training"] if x["fold"] == 0]
    ids = [Path(x["label"]).parent.name for x in cases]
    if args.limit:
        ids = ids[: args.limit]
    print(f"Fold 0: {len(ids)} ca\n")

    rows, t_start = [], time.time()
    with zipfile.ZipFile(ZIP) as zf, tempfile.TemporaryDirectory() as tmp:
        tmpdir = Path(tmp)
        for i, cid in enumerate(ids, 1):
            try:
                cdir = extract_case(zf, cid, tmpdir)
                vol = np.stack([
                    np.asanyarray(nib.load(str(cdir / f"{cid}-{m}.nii.gz")).dataobj, dtype=np.float32)
                    for m in MODALITIES
                ])
                seg = np.asanyarray(nib.load(str(cdir / f"{cid}-seg.nii.gz")).dataobj).astype(np.uint8)

                probs = predict(net, vol, device, tuple(args.roi), 1, 0.5)
                row = {"case": cid}
                for r, gt, p in zip(REGIONS, gt_regions(seg), probs):
                    d, j = dice_iou(p > 0.5, gt)
                    row[f"dice_{r}"], row[f"iou_{r}"] = round(d, 4), round(j, 4)
                row["dice_avg"] = round(np.mean([row[f"dice_{r}"] for r in REGIONS]), 4)
                row["iou_avg"] = round(np.mean([row[f"iou_{r}"] for r in REGIONS]), 4)
                rows.append(row)

                el = time.time() - t_start
                eta = el / i * (len(ids) - i)
                print(f"[{i:>3}/{len(ids)}] {cid}  Dice {row['dice_avg']:.4f}  "
                      f"IoU {row['iou_avg']:.4f}  | con ~{eta/60:.0f} phut", flush=True)
            except Exception as e:
                print(f"[{i:>3}/{len(ids)}] {cid}  LOI {type(e).__name__}: {e}", flush=True)
            finally:
                shutil.rmtree(tmpdir / cid, ignore_errors=True)

    if not rows:
        print("Khong co ket qua.")
        return

    with open(args.out, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)

    print("\n" + "=" * 62)
    print(f"KET QUA TREN FOLD 0 — {len(rows)} ca")
    print("=" * 62)
    print(f"{'Vung':<8} {'Dice (TB +- do lech)':<26} {'IoU (TB +- do lech)'}")
    print("-" * 62)
    for r in REGIONS:
        d = np.array([x[f"dice_{r}"] for x in rows])
        j = np.array([x[f"iou_{r}"] for x in rows])
        print(f"{r:<8} {d.mean():.4f} +- {d.std():.4f}          {j.mean():.4f} +- {j.std():.4f}")
    da = np.array([x["dice_avg"] for x in rows])
    ja = np.array([x["iou_avg"] for x in rows])
    print("-" * 62)
    print(f"{'TB':<8} {da.mean():.4f} +- {da.std():.4f}          {ja.mean():.4f} +- {ja.std():.4f}")
    print(f"\nChi tiet tung ca: {args.out}")
    print(f"Tong thoi gian: {(time.time() - t_start)/60:.1f} phut")


if __name__ == "__main__":
    main()
