"""Cham diem model theo KICH THUOC KHOI U — tra loi cau hoi cua thay ve "khoi u be".

Chay tren fold 0 cua BraTS 2023 GLI (tap validation luc train). Voi moi ca:
  - do Dice / IoU cho WT, TC, ET
  - do the tich khoi u that (ml) tu nhan bac si
roi chia ca theo nhom the tich va bao Dice trung binh tung nhom.

    python eval_by_size.py --ckpt ../Model/model/model.pt
    python eval_by_size.py --ckpt ../Model/model_epoch30_dice0.9017.pt --out eval_cu.csv

Chay lai duoc: ca da co trong file CSV se duoc bo qua, nen dut giua chung khong mat gi.
"""
from __future__ import annotations

import argparse
import csv
import shutil
import json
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

# Nguong chia nhom (ml) — moc 5 ml lay theo phan tich truoc do: 37% ca duoi 5 ml
BINS = [(0, 5, "rat nho  (<5 ml)"),
        (5, 20, "nho      (5-20 ml)"),
        (20, 50, "vua      (20-50 ml)"),
        (50, 1e9, "lon      (>50 ml)")]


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
    out = dest / case_id
    out.mkdir(parents=True, exist_ok=True)
    prefix = f"ASNR-MICCAI-BraTS2023-GLI-Challenge-TrainingData/{case_id}/"
    for suffix in [*MODALITIES, "seg"]:
        with zf.open(f"{prefix}{case_id}-{suffix}.nii.gz") as src, \
             open(out / f"{case_id}-{suffix}.nii.gz", "wb") as dst:
            shutil.copyfileobj(src, dst)
    return out


def group_of(vol_ml: float) -> str:
    for lo, hi, name in BINS:
        if lo <= vol_ml < hi:
            return name
    return BINS[-1][2]


def report(rows: list[dict]) -> None:
    """In bang tong ket: toan bo + chia theo nhom the tich."""
    def block(title: str, sel: list[dict]) -> None:
        if not sel:
            return
        line = f"{title:<22}{len(sel):>5}"
        for r in REGIONS:
            line += f"{np.mean([x['dice_' + r] for x in sel]):>10.4f}"
        line += f"{np.mean([x['dice_avg'] for x in sel]):>10.4f}"
        print(line)

    print("\n" + "=" * 78)
    print(f"KET QUA THEO KICH THUOC KHOI U — {len(rows)} ca (fold 0)")
    print("=" * 78)
    print(f"{'Nhom':<22}{'So ca':>5}{'Dice WT':>10}{'Dice TC':>10}{'Dice ET':>10}{'Dice TB':>10}")
    print("-" * 78)
    for lo, hi, name in BINS:
        block(name, [x for x in rows if lo <= x["wt_ml"] < hi])
    print("-" * 78)
    block("TAT CA", rows)
    print("=" * 78)

    small = [x for x in rows if x["wt_ml"] < 5]
    big = [x for x in rows if x["wt_ml"] >= 50]
    if small and big:
        ds = np.mean([x["dice_avg"] for x in small])
        db = np.mean([x["dice_avg"] for x in big])
        print(f"\nChenh lech u rat nho so voi u lon: {ds:.4f} vs {db:.4f}  "
              f"({(db - ds) * 100:+.1f} diem Dice)")
    if small:
        worst = sorted(small, key=lambda x: x["dice_avg"])[:5]
        print("\n5 ca u rat nho lam kem nhat:")
        for x in worst:
            print(f"  {x['case']}  {x['wt_ml']:6.2f} ml  Dice TB {x['dice_avg']:.4f}"
                  f"  (WT {x['dice_WT']:.3f} TC {x['dice_TC']:.3f} ET {x['dice_ET']:.3f})")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ckpt", type=Path, required=True)
    ap.add_argument("--roi", type=int, nargs=3, default=[128, 128, 128],
                    help="ROI sliding-window; giam xuong neu GPU het bo nho")
    ap.add_argument("--limit", type=int, default=0, help="0 = chay het fold 0")
    ap.add_argument("--out", type=Path, default=ROOT / "inference" / "eval_by_size.csv")
    ap.add_argument("--device", default="")
    args = ap.parse_args()

    device = args.device or ("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Checkpoint: {args.ckpt.name} | device {device} | ROI {args.roi}")

    cases = [x for x in json.load(open(DATALIST))["training"] if x["fold"] == 0]
    ids = [Path(x["label"]).parent.name for x in cases]
    if args.limit:
        ids = ids[: args.limit]

    # chay lai duoc: doc lai nhung ca da cham
    rows: list[dict] = []
    if args.out.exists():
        # utf-8-sig: file duoc ghi kem BOM, doc bang utf-8 thuong thi ten cot dau
        # thanh "﻿case" -> vong lap duoi se goi float() vao ma ca va chet
        with open(args.out, encoding="utf-8-sig") as fh:
            for r in csv.DictReader(fh):
                rows.append({k: (v if k in ("case", "nhom") else float(v)) for k, v in r.items()})
        done = {r["case"] for r in rows}
        ids = [i for i in ids if i not in done]
        print(f"Da co {len(rows)} ca trong {args.out.name}, con {len(ids)} ca")

    if not ids:
        report(rows)
        return

    net = build_model(args.ckpt, device)
    t0 = time.time()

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
                zooms = nib.load(str(cdir / f"{cid}-seg.nii.gz")).header.get_zooms()[:3]
                vox_ml = float(np.prod(zooms)) / 1000.0

                probs = predict(net, vol, device, tuple(args.roi), 1, 0.5)

                gts = gt_regions(seg)
                row = {"case": cid}
                for r, gt, p in zip(REGIONS, gts, probs):
                    d, j = dice_iou(p > 0.5, gt)
                    row[f"dice_{r}"], row[f"iou_{r}"] = round(d, 4), round(j, 4)
                    row[f"{r.lower()}_ml"] = round(float(gt.sum()) * vox_ml, 2)
                row["dice_avg"] = round(float(np.mean([row[f"dice_{r}"] for r in REGIONS])), 4)
                row["nhom"] = group_of(row["wt_ml"])
                rows.append(row)

                # ghi ngay sau moi ca -> dut giua chung khong mat du lieu
                with open(args.out, "w", newline="", encoding="utf-8-sig") as fh:
                    w = csv.DictWriter(fh, fieldnames=list(rows[0]))
                    w.writeheader()
                    w.writerows(rows)

                el = time.time() - t0
                print(f"[{i:>3}/{len(ids)}] {cid}  {row['wt_ml']:7.2f} ml  "
                      f"Dice {row['dice_avg']:.4f}  | con ~{el / i * (len(ids) - i) / 60:.0f} phut",
                      flush=True)
            except torch.cuda.OutOfMemoryError:
                print(f"[{i:>3}/{len(ids)}] {cid}  HET BO NHO GPU — giam --roi roi chay lai", flush=True)
                torch.cuda.empty_cache()
            except Exception as e:
                print(f"[{i:>3}/{len(ids)}] {cid}  LOI {type(e).__name__}: {e}", flush=True)
            finally:
                shutil.rmtree(tmpdir / cid, ignore_errors=True)

    report(rows)
    print(f"\nChi tiet tung ca: {args.out}")
    print(f"Tong thoi gian: {(time.time() - t0) / 60:.1f} phut")


if __name__ == "__main__":
    main()
