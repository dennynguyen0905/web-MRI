"""Inference BraTS bang checkpoint Auto3DSeg (SegResNetDS) — chay LOCAL tren may bac si.

Nap 4 modality NIfTI cua mot ca -> sliding-window inference -> mask 3D.
Xuat ra file *-seg.nii.gz theo dung quy uoc nhan BraTS 2023 de viewer doc duoc:
    1 = NCR (hoai tu)   2 = ED (phu)   3 = ET (bat thuoc)

Model xuat 3 kenh sigmoid chong nhau (WT / TC / ET), duoc chuyen nguoc ve nhan 1/2/3.

Vi du:
    python infer_brats.py --case ../viewer/data/BraTS_val_001 \
                          --ckpt ../model_epoch30_dice0.9017.pt
"""
from __future__ import annotations

import argparse
import time
from pathlib import Path

import nibabel as nib
import numpy as np
import torch
from monai.inferers import sliding_window_inference
from monai.networks.nets import SegResNetDS
from monai.transforms import NormalizeIntensity

# Thu tu kenh PHAI khop voi datalist luc train (xem prepare_data.py):
#   FLAIR(t2f) -> T1(t1n) -> T1c(t1c) -> T2(t2w)
MODALITIES = ["t2f", "t1n", "t1c", "t2w"]

# Tham so kien truc — lay tu work_s3/segresnet_0/configs/hyper_parameters.yaml
NET_KWARGS = dict(
    spatial_dims=3,
    init_filters=32,
    blocks_down=[1, 2, 2, 4, 4],
    norm="instance",          # config ghi INSTANCE_NVFUSER; state_dict giong InstanceNorm
    in_channels=len(MODALITIES),
    out_channels=3,           # WT, TC, ET
    dsdepth=4,
)


# ---------------------------------------------------------------------------
# Nap model
# ---------------------------------------------------------------------------
def build_model(ckpt: Path, device: str) -> SegResNetDS:
    net = SegResNetDS(**NET_KWARGS)

    obj = torch.load(str(ckpt), map_location="cpu", weights_only=False)
    sd = obj
    if isinstance(obj, dict):
        for key in ("state_dict", "model", "network_weights"):
            if key in obj and isinstance(obj[key], dict):
                sd = obj[key]
                break
    # bo tien to cua DataParallel/DDP neu co
    sd = {(k[7:] if k.startswith("module.") else k): v for k, v in sd.items()}

    missing, unexpected = net.load_state_dict(sd, strict=False)
    if missing:
        print(f"  [!] thieu {len(missing)} khoa, vi du: {missing[:3]}")
    if unexpected:
        print(f"  [!] thua  {len(unexpected)} khoa, vi du: {unexpected[:3]}")
    if len(missing) > 10:
        raise RuntimeError(
            "State_dict khong khop kien truc. Kiem tra lai NET_KWARGS so voi "
            "hyper_parameters.yaml cua lan train."
        )

    if isinstance(obj, dict):
        info = {k: obj[k] for k in ("epoch", "best_metric", "best_avg_dice_score") if k in obj}
        if info:
            print(f"  checkpoint: {info}")

    return net.to(device).eval()


# ---------------------------------------------------------------------------
# Doc du lieu mot ca
# ---------------------------------------------------------------------------
def find_modalities(case_dir: Path) -> dict[str, Path]:
    """Tim 4 file modality trong thu muc ca (ten kieu BraTS-GLI-00000-000-t2f.nii.gz)."""
    found = {}
    for mod in MODALITIES:
        hits = sorted(case_dir.glob(f"*-{mod}.nii*")) or sorted(case_dir.glob(f"*{mod}.nii*"))
        if not hits:
            raise FileNotFoundError(f"Khong thay modality '{mod}' trong {case_dir}")
        found[mod] = hits[0]
    return found


def load_case(case_dir: Path) -> tuple[np.ndarray, np.ndarray, nib.Nifti1Header]:
    """Tra ve (volume [4,D,H,W] float32, affine, header) cua anh dau tien."""
    files = find_modalities(case_dir)
    vols, affine, header = [], None, None
    for mod in MODALITIES:
        img = nib.load(str(files[mod]))
        arr = np.asanyarray(img.dataobj, dtype=np.float32)
        if affine is None:
            affine, header = img.affine, img.header
        elif arr.shape != vols[0].shape:
            raise ValueError(
                f"Kich thuoc khong khop: {mod} {arr.shape} vs {MODALITIES[0]} {vols[0].shape}. "
                "Cac modality phai da duoc dong dang ky (co-registered)."
            )
        vols.append(arr)
        print(f"  {mod:4} {files[mod].name}  {arr.shape}")
    return np.stack(vols, axis=0), affine, header


def foreground_bbox(vol: np.ndarray, margin: int = 8) -> tuple[slice, slice, slice]:
    """Bbox vung khac 0 (nao sau khi skull-strip) — giong crop_foreground luc train."""
    mask = vol.max(axis=0) > 0
    if not mask.any():
        return (slice(None),) * 3
    out = []
    for ax in range(3):
        idx = np.where(mask.any(axis=tuple(i for i in range(3) if i != ax)))[0]
        lo = max(int(idx[0]) - margin, 0)
        hi = min(int(idx[-1]) + 1 + margin, mask.shape[ax])
        out.append(slice(lo, hi))
    return tuple(out)


# ---------------------------------------------------------------------------
# Inference
# ---------------------------------------------------------------------------
@torch.no_grad()
def predict(net, vol: np.ndarray, device: str, roi, sw_batch: int, overlap: float) -> np.ndarray:
    """Tra ve xac suat 3 kenh [3,D,H,W] tren toan bo khoi (da ghep lai sau crop)."""
    bbox = foreground_bbox(vol)
    crop = vol[(slice(None), *bbox)]
    print(f"  crop foreground: {vol.shape[1:]} -> {crop.shape[1:]}")

    # z-score tren voxel khac 0, tung kenh — khop normalize_mode: meanstd luc train
    crop = NormalizeIntensity(nonzero=True, channel_wise=True)(crop)

    x = torch.as_tensor(np.ascontiguousarray(crop))[None].to(device)
    if str(device).startswith("cuda"):
        with torch.amp.autocast("cuda", dtype=torch.float16):
            logits = sliding_window_inference(
                inputs=x, roi_size=roi, sw_batch_size=sw_batch, predictor=net,
                overlap=overlap, mode="gaussian", device=device, sw_device=device,
            )
    else:
        logits = sliding_window_inference(
            inputs=x, roi_size=roi, sw_batch_size=sw_batch, predictor=net,
            overlap=overlap, mode="gaussian", device=device, sw_device=device,
        )
    probs_crop = torch.sigmoid(logits.float())[0].cpu().numpy()

    probs = np.zeros((3, *vol.shape[1:]), dtype=np.float32)
    probs[(slice(None), *bbox)] = probs_crop
    return probs


def to_brats_labels(probs: np.ndarray, thr: float = 0.5) -> np.ndarray:
    """3 kenh sigmoid chong nhau (WT,TC,ET) -> nhan BraTS 1=NCR, 2=ED, 3=ET."""
    wt, tc, et = probs[0] > thr, probs[1] > thr, probs[2] > thr
    seg = np.zeros(wt.shape, dtype=np.uint8)
    seg[wt] = 2      # phu, se bi ghi de o vung loi
    seg[tc] = 1      # loi hoai tu
    seg[et] = 3      # bat thuoc — uu tien cao nhat
    return seg


def summarize(seg: np.ndarray, zooms) -> None:
    vox_ml = float(np.prod(zooms)) / 1000.0
    regions = {
        "WT (toan u)": np.isin(seg, [1, 2, 3]),
        "TC (loi u)": np.isin(seg, [1, 3]),
        "ET (bat thuoc)": seg == 3,
    }
    print("\n  Vung          voxel        the tich")
    for name, m in regions.items():
        n = int(m.sum())
        print(f"  {name:16} {n:>9,}  {n * vox_ml:8.2f} ml")


# ---------------------------------------------------------------------------
def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--case", required=True, type=Path,
                    help="Thu muc chua 4 file NIfTI cua mot ca")
    ap.add_argument("--ckpt", required=True, type=Path, help="Duong dan model .pt")
    ap.add_argument("--out", type=Path, default=None,
                    help="File mask xuat ra (mac dinh <case>/<ten ca>-seg.nii.gz)")
    ap.add_argument("--roi", type=int, nargs=3, default=[160, 160, 128],
                    help="ROI sliding-window. Da do tren RTX 3050 Ti 4GB: "
                         "160x160x128 -> 2.5GB/5.4s (mac dinh, nhanh nhat); "
                         "128x128x128 -> 1.8GB/6.0s; "
                         "224x224x144 (bang luc train) -> 5.1GB, tran sang RAM, 18s")
    ap.add_argument("--sw-batch", type=int, default=1)
    ap.add_argument("--overlap", type=float, default=0.5)
    ap.add_argument("--device", default=None, help="cuda / cpu (mac dinh: tu chon)")
    args = ap.parse_args()

    device = args.device or ("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Device: {device}")
    if device == "cuda":
        print(f"  {torch.cuda.get_device_name(0)} "
              f"({torch.cuda.get_device_properties(0).total_memory / 1024**3:.1f} GB)")

    print(f"\nNap model: {args.ckpt.name}")
    net = build_model(args.ckpt, device)

    print(f"\nNap ca: {args.case}")
    vol, affine, header = load_case(args.case)

    print("\nInference...")
    t0 = time.time()
    probs = predict(net, vol, device, tuple(args.roi), args.sw_batch, args.overlap)
    seg = to_brats_labels(probs)
    print(f"  xong sau {time.time() - t0:.1f}s")

    zooms = header.get_zooms()[:3]
    summarize(seg, zooms)

    out = args.out or (args.case / f"{args.case.name}-seg.nii.gz")
    out.parent.mkdir(parents=True, exist_ok=True)
    img = nib.Nifti1Image(seg, affine)
    img.header.set_zooms(zooms)
    nib.save(img, str(out))
    print(f"\nDa luu mask: {out}")
    print("Dua thu muc ca nay vao viewer/data/ de xem overlay va do kich thuoc.")


if __name__ == "__main__":
    main()
