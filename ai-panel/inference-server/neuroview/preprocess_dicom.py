"""Tien xu ly DICOM benh vien -> dinh dang BraTS de dua vao model.

Pipeline 5 buoc:
  1. Chon dung 4 chuoi T1 / T1c / T2 / FLAIR trong hang chuc chuoi cua mot ca
  2. DICOM -> NIfTI              (dcm2niix)
  3. Dong dang ky 3 chuoi ve T1c (SimpleITK, rigid 6 bac tu do)
  4. Resample 1mm dang huong     (SimpleITK)
  5. Tach so                     (HD-BET) — ap chung mot mask cho ca 4 chuoi

Xuat ra <out>/<ten_ca>/<ten_ca>-{t2f,t1n,t1c,t2w}.nii.gz — dung ten ma infer_brats.py doc.

    python preprocess_dicom.py --case "../AI MRI 2026/Adenoma 1.zip" --out ../hospital_work
    python preprocess_dicom.py --case <thu_muc_da_giai_nen> --out ../hospital_work --dry

LUU Y BAO MAT: du lieu benh vien chua thong tin dinh danh benh nhan.
Chi chay tren may local, khong dua len server dung chung.
"""
from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

import pydicom
import SimpleITK as sitk

# Chuỗi không bao giờ dùng làm đầu vào cho model
EXCLUDE = re.compile(
    r"localizer|scout|calibration|survey|dwi|adc|trace|diffusion|swi|tof|"
    r"screen\s*save|posdisp|mpr\b|dynamic|perfusion|asl|mip|\bnd$|^col:|^pjn:|"
    r"apparent\s*diffusion|t2\*|stir",
    re.I,
)
# 'tiem' = tiêm (tiếng Việt), máy Philips ở bệnh viện ghi 'T1W_TIEM' cho ảnh sau tiêm thuốc
CONTRAST = re.compile(r"\+\s*c\b|\bc\s*\+|post|gad|gd\b|contrast|\+gd|tiem", re.I)
# 'w' ở cuối: T1W / T2W (Philips). Không có 'w?' thì \bt1\b trượt hết các chuỗi này.
T1_HINT = re.compile(r"\bt1w?\b|bravo|mprage|mp-rage|spgr|lava|vibe|fspgr|tfe", re.I)
T2_HINT = re.compile(r"\bt2w?\b|tse|fse|frfse", re.I)
FLAIR_HINT = re.compile(r"flair", re.I)
AXIAL_HINT = re.compile(r"\bax\b|axial|_tra\b|transverse", re.I)


def normalize(desc: str) -> str:
    """Dấu '_' là ký tự chữ trong regex nên '\\bt2\\b' KHÔNG khớp 'T2_AXIAL'.
    Đổi '_' và '-' thành khoảng trắng để các mẫu \\b hoạt động đúng."""
    return re.sub(r"[_\-]+", " ", desc).strip()


def classify(desc: str, has_contrast_tag: bool) -> str | None:
    """Đoán modality từ SeriesDescription. Trả về t1n / t1c / t2w / t2f hoặc None."""
    desc = normalize(desc)
    if EXCLUDE.search(desc):
        return None
    is_t1 = bool(T1_HINT.search(desc))
    is_flair = bool(FLAIR_HINT.search(desc))
    has_ce = bool(CONTRAST.search(desc)) or has_contrast_tag

    # "SAG T1 FLAIR" là T1, không phải FLAIR -> xét T1 trước
    if is_t1:
        return "t1c" if has_ce else "t1n"
    if is_flair:
        return "t2f"
    if T2_HINT.search(desc):
        return "t2w"
    return None


def score(info: dict) -> tuple:
    """Thứ tự ưu tiên: đủ 40 lát -> hướng axial -> nhiều lát hơn -> lát mỏng hơn. Dùng để chọn giữa các chuỗi trùng loại."""
    return (info["n"] >= 40, info["axial"], info["n"], -info["thick"])


def survey(case_dir: Path) -> dict[str, dict]:
    """Quét mọi chuỗi con, phân loại, chọn chuỗi tốt nhất cho từng modality."""
    found: dict[str, list[dict]] = {}
    for sub in sorted(p for p in case_dir.rglob("*") if p.is_dir()):
        # Nhiều máy chụp ghi tệp KHÔNG có đuôi .dcm. Chỉ lọc theo "*.dcm" thì ca
        # đó thành ra không có chuỗi nào — im lặng, không báo lỗi gì.
        files = sorted(sub.glob("*.dcm"))
        if not files:
            files = sorted(p for p in sub.iterdir() if p.is_file())
        if len(files) < 5:
            continue
        try:
            ds = pydicom.dcmread(str(files[0]), stop_before_pixels=True, force=True)
        except Exception:
            continue
        desc = str(getattr(ds, "SeriesDescription", "")).strip()
        agent = str(getattr(ds, "ContrastBolusAgent", "") or "").strip()
        mod = classify(desc, bool(agent))
        info = {
            "dir": sub, "desc": desc, "n": len(files),
            "thick": float(getattr(ds, "SliceThickness", 0) or 0),
            "axial": bool(AXIAL_HINT.search(normalize(desc))),
            "modality": mod,
        }
        if mod:
            found.setdefault(mod, []).append(info)
    return {m: max(v, key=score) for m, v in found.items()}


def dcm_to_nifti(series_dir: Path, out_dir: Path, tag: str) -> Path:
    """Gọi dcm2niix. Trả về file .nii.gz sinh ra."""
    import dcm2niix
    out_dir.mkdir(parents=True, exist_ok=True)
    # encoding/errors: dcm2niix in ký tự ngoài cp1252 -> thread đọc output sẽ vỡ nếu không đặt
    subprocess.run(
        [dcm2niix.bin, "-z", "y", "-f", tag, "-o", str(out_dir), "-b", "n", str(series_dir)],
        capture_output=True, text=True, encoding="utf-8", errors="replace", check=False,
    )
    hits = sorted(out_dir.glob(f"{tag}*.nii.gz"))
    if not hits:
        raise RuntimeError(f"dcm2niix khong sinh duoc NIfTI cho {series_dir.name}")
    return max(hits, key=lambda p: p.stat().st_size)   # bản đầy đủ nhất


def resample_iso(img: sitk.Image, spacing: float = 1.0, is_label: bool = False) -> sitk.Image:
    old_sp, old_sz = img.GetSpacing(), img.GetSize()
    new_sz = [int(round(sz * sp / spacing)) for sz, sp in zip(old_sz, old_sp)]
    r = sitk.ResampleImageFilter()
    r.SetOutputSpacing([spacing] * 3)
    r.SetSize(new_sz)
    r.SetOutputDirection(img.GetDirection())
    r.SetOutputOrigin(img.GetOrigin())
    r.SetInterpolator(sitk.sitkNearestNeighbor if is_label else sitk.sitkBSpline)
    r.SetDefaultPixelValue(0)
    return r.Execute(img)


def register(moving: sitk.Image, fixed: sitk.Image) -> sitk.Image:
    """Đồng đăng ký cứng (rigid, 6 bậc tự do) — dùng cho ảnh cùng một bệnh nhân."""
    f = sitk.Cast(fixed, sitk.sitkFloat32)
    m = sitk.Cast(moving, sitk.sitkFloat32)
    init = sitk.CenteredTransformInitializer(
        f, m, sitk.Euler3DTransform(), sitk.CenteredTransformInitializerFilter.GEOMETRY
    )
    reg = sitk.ImageRegistrationMethod()
    reg.SetMetricAsMattesMutualInformation(numberOfHistogramBins=50)
    reg.SetMetricSamplingStrategy(reg.RANDOM)
    reg.SetMetricSamplingPercentage(0.10, seed=42)
    reg.SetInterpolator(sitk.sitkLinear)
    reg.SetOptimizerAsRegularStepGradientDescent(
        learningRate=2.0, minStep=1e-4, numberOfIterations=200,
        gradientMagnitudeTolerance=1e-8,
    )
    reg.SetOptimizerScalesFromPhysicalShift()
    reg.SetShrinkFactorsPerLevel([4, 2, 1])
    reg.SetSmoothingSigmasPerLevel([2, 1, 0])
    reg.SmoothingSigmasAreSpecifiedInPhysicalUnitsOn()
    reg.SetInitialTransform(init, inPlace=False)
    tf = reg.Execute(f, m)
    return sitk.Resample(m, f, tf, sitk.sitkBSpline, 0.0, m.GetPixelID())


def skull_strip(t1c_path: Path, work: Path, device: str = "cuda") -> Path:
    """HD-BET trên T1c -> trả về file mask não (0/1).

    Máy bệnh viện không có card đồ họa nên phải chạy được cả trên CPU. Trên CPU
    thì tắt luôn TTA (test time augmentation): HD-BET khuyến nghị vậy, nó bỏ 8
    lần suy luận lặp lại nên nhanh lên nhiều mà mask gần như không đổi.
    """
    out = work / "bet.nii.gz"
    lenh = ["hd-bet", "-i", str(t1c_path), "-o", str(out), "-device", device,
            "--save_bet_mask"]
    if device == "cpu":
        lenh.append("--disable_tta")
    subprocess.run(
        lenh,
        capture_output=True, text=True, encoding="utf-8", errors="replace", check=True,
    )
    for cand in (out.with_name("bet_bet.nii.gz"), work / "bet_bet.nii.gz"):
        if cand.exists():
            return cand
    hits = sorted(work.glob("*bet*mask*.nii.gz")) + sorted(work.glob("*_bet.nii.gz"))
    if hits:
        return hits[0]
    raise RuntimeError("Khong tim thay mask cua HD-BET")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--case", required=True, type=Path, help="File .zip hoac thu muc ca DICOM")
    ap.add_argument("--out", required=True, type=Path, help="Thu muc xuat ket qua")
    ap.add_argument("--name", default=None, help="Ten ca (mac dinh lay tu ten file/thu muc)")
    ap.add_argument("--dry", action="store_true", help="Chi khao sat + in chuoi chon duoc, khong xu ly")
    ap.add_argument("--no-strip", action="store_true", help="Bo qua buoc tach so (de so sanh)")
    ap.add_argument("--device", default="cuda", choices=["cuda", "cpu"],
                    help="Thiet bi chay HD-BET. May benh vien khong co GPU thi dung cpu")
    args = ap.parse_args()

    name = args.name or args.case.stem.replace(" ", "_")
    print(f"=== Ca: {name} ===\n")

    tmp = Path(tempfile.mkdtemp(prefix="prep_"))
    try:
        if args.case.suffix.lower() == ".zip":
            print("Giai nen...")
            with zipfile.ZipFile(args.case) as zf:
                zf.extractall(tmp / "dcm")
            case_dir = tmp / "dcm"
        else:
            case_dir = args.case

        print("Khao sat va chon chuoi:")
        picked = survey(case_dir)
        for mod in ["t2f", "t1n", "t1c", "t2w"]:
            i = picked.get(mod)
            if i:
                print(f"  {mod:4} <- {i['dir'].name:>6}  n={i['n']:>4}  "
                      f"day {i['thick']:.1f}mm  {'AX ' if i['axial'] else '   '} {i['desc']}")
            else:
                print(f"  {mod:4} <- KHONG TIM THAY")

        missing = [m for m in ["t2f", "t1n", "t1c", "t2w"] if m not in picked]
        if missing:
            print(f"\n!! Thieu {missing} -> ca nay KHONG chay duoc model.")
            if not args.dry:
                return
        if args.dry:
            return

        print("\nDICOM -> NIfTI:")
        nii = {}
        for mod, i in picked.items():
            nii[mod] = dcm_to_nifti(i["dir"], tmp / "nii", mod)
            print(f"  {mod:4} {nii[mod].name}")

        print("\nDong dang ky ve t1c + resample 1mm:")
        fixed = resample_iso(sitk.ReadImage(str(nii["t1c"])))
        imgs = {"t1c": fixed}
        for mod in ["t2f", "t1n", "t2w"]:
            imgs[mod] = register(sitk.ReadImage(str(nii[mod])), fixed)
            print(f"  {mod:4} xong")
        print(f"  kich thuoc chung: {fixed.GetSize()}  spacing {fixed.GetSpacing()}")

        if not args.no_strip:
            print("\nTach so (HD-BET)...")
            reg_t1c = tmp / "t1c_reg.nii.gz"
            sitk.WriteImage(imgs["t1c"], str(reg_t1c))
            mask = sitk.ReadImage(str(skull_strip(reg_t1c, tmp, args.device)))
            mask = sitk.Cast(mask > 0, sitk.sitkFloat32)
            # HD-BET ghi mask qua float32 nên ma trận hướng lệch ~1e-7 so với ảnh gốc,
            # vượt dung sai 1e-6 của SimpleITK -> "Inputs do not occupy the same physical
            # space". Cùng một lưới điểm nên chỉ cần áp lại thông tin không gian của ảnh.
            if mask.GetSize() == imgs["t1c"].GetSize():
                mask.CopyInformation(imgs["t1c"])
            else:
                mask = sitk.Resample(mask, imgs["t1c"], sitk.Transform(),
                                     sitk.sitkNearestNeighbor, 0.0, sitk.sitkFloat32)
            for mod in imgs:
                imgs[mod] = sitk.Cast(imgs[mod], sitk.sitkFloat32) * mask
            print("  xong")

        dest = args.out / name
        dest.mkdir(parents=True, exist_ok=True)
        for mod, img in imgs.items():
            sitk.WriteImage(img, str(dest / f"{name}-{mod}.nii.gz"))
        print(f"\nDa xuat 4 chuoi: {dest}")
        print("Chay tiep:")
        print(f'  python infer_brats.py --case "{dest}" --ckpt ../Model/model_epoch30_dice0.9017.pt')
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
