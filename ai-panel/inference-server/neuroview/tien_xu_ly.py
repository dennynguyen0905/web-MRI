"""Tien xu ly thu muc DICOM THO cua may chup -> 4 chuoi dung dinh dang model can.

Vi sao tach rieng khoi chay_ai.py: buoc nay keo theo SimpleITK, dcm2niix va
HD-BET — nang hon han phan con lai. De rieng thi PyInstaller de goi, va khi go
loi cung chay thu duoc mot minh.

Nam buoc, giong het `inference/preprocess_dicom.py`:

  1. Chon dung 4 chuoi T1 / T1c / T2 / FLAIR trong hang chuc chuoi cua mot ca
  2. DICOM -> NIfTI              (dcm2niix)
  3. Dong dang ky 3 chuoi ve T1c (SimpleITK, rigid 6 bac tu do)
  4. Resample 1mm dang huong
  5. Tach so                     (HD-BET) — ap chung mot mask cho ca 4 chuoi

Khac mot cho: HD-BET goi THANG bang API Python chu khong qua lenh `hd-bet`.
Ban dong goi khong co lenh do, va goi thang thi khong phai bat mot tien trinh
python thu hai.
"""
from __future__ import annotations

from pathlib import Path
from typing import Callable

import SimpleITK as sitk

# Cac ham chon chuoi / doi dinh dang dung chung voi ban chay tay, khong chep lai:
# sua mot cho thi ca hai duong deu doi theo.
from neuroview.preprocess_dicom import (
    dcm_to_nifti,
    normalize,
    register,
    resample_iso,
    survey,
)

CHUOI = ["t2f", "t1n", "t1c", "t2w"]

# Ten tieng Viet de hien len man hinh cho bac si doc.
TEN_VIET = {
    "t1n": "T1",
    "t1c": "T1 sau tiêm thuốc",
    "t2w": "T2",
    "t2f": "T2 FLAIR",
}


def khao_sat(thu_muc: Path) -> dict:
    """Quet mot thu muc tho, tra ve 4 chuoi may dinh dung va cac chuoi thay the.

    Tra ve dang thuan JSON de Electron day thang ra man hinh cho bac si xac nhan.
    Buoc chon chuoi la cho duy nhat co the sai am tham: ca nao khong co T1 thuong
    thi may vo lay mot chuoi T1 khac, chay den cuoi moi biet ket qua hong.
    """
    chon = survey(thu_muc)
    ra: dict = {"thu_muc": str(thu_muc), "chon": {}, "thieu": [], "tat_ca": []}

    for sub in sorted(p for p in thu_muc.rglob("*") if p.is_dir()):
        tep = sorted(sub.glob("*.dcm")) or sorted(p for p in sub.iterdir() if p.is_file())
        if len(tep) < 5:
            continue
        ra["tat_ca"].append({"thu_muc": sub.name, "so_anh": len(tep)})

    for mod in CHUOI:
        i = chon.get(mod)
        if i is None:
            ra["thieu"].append(mod)
            continue
        ra["chon"][mod] = {
            "ten_viet": TEN_VIET[mod],
            "thu_muc": i["dir"].name,
            "duong_dan": str(i["dir"]),
            "mo_ta": i["desc"],
            "so_anh": i["n"],
            "day_mm": round(i["thick"], 1),
            "axial": i["axial"],
        }
    return ra


def _thu_muc_trong_so() -> Path | None:
    """Thu muc chua trong so cua HD-BET kem trong ban cai.

    Tra ve None khi chay tu ma nguon — luc do dung thu muc mac dinh cua HD-BET
    trong thu muc nguoi dung, khong can dong goi gi.
    """
    import sys

    goc = getattr(sys, "_MEIPASS", None)
    if goc is None:
        return None
    p = Path(goc) / "hd_bet_params" / "release_2.0.0"
    return p if p.is_dir() else None


def _tach_so(t1c: sitk.Image, tam: Path, thiet_bi: str) -> sitk.Image:
    """HD-BET tren T1c -> mask nao 0/1, goi thang bang API Python.

    Chay CPU thi tat TTA: HD-BET khuyen nghi vay, no bo 8 lan suy luan lap lai
    nen nhanh hon han ma mask gan nhu khong doi (da do: lech 0,0% the tich).
    """
    import torch

    # PHAI tro duong dan trong so TRUOC khi nap hd_bet_prediction: module do lam
    # `from HD_BET.paths import folder_with_parameter_files`, tuc la chep gia tri
    # ngay luc nap. Sua sau thi khong con tac dung.
    # Mac dinh HD-BET tim trong so o ~/hd-bet_params va tu tai ve neu thieu —
    # may benh vien khong co mang, phai kem san trong ban cai.
    import HD_BET.paths as hd_bet_paths

    trong_so = _thu_muc_trong_so()
    if trong_so is not None:
        hd_bet_paths.folder_with_parameter_files = str(trong_so)

    from HD_BET.hd_bet_prediction import get_hdbet_predictor, hdbet_predict

    vao = tam / "t1c_reg.nii.gz"
    sitk.WriteImage(t1c, str(vao))
    ra = tam / "bet.nii.gz"

    predictor = get_hdbet_predictor(
        use_tta=(thiet_bi != "cpu"),
        device=torch.device(thiet_bi),
        verbose=False,
    )
    hdbet_predict(str(vao), str(ra), predictor,
                  keep_brain_mask=True, compute_brain_extracted_image=False)

    for ten in ("bet_bet.nii.gz", "bet_bet.nii.gz"):
        p = ra.with_name(ten)
        if p.exists():
            return sitk.ReadImage(str(p))
    hits = sorted(tam.glob("*bet*.nii.gz"))
    if not hits:
        raise RuntimeError("HD-BET khong sinh duoc mask nao")
    return sitk.ReadImage(str(hits[0]))


def chay(thu_muc: Path, ra: Path, ten_ca: str, thiet_bi: str = "cpu",
         chon_tay: dict[str, str] | None = None,
         bao: Callable[[str, float, str], None] | None = None) -> Path:
    """Chay ca 5 buoc. Tra ve thu muc chua 4 file NIfTI da san sang cho model.

    `chon_tay` la cac chuoi bac si tu chon de de len tren lua chon cua may,
    dang {'t1n': '<duong dan thu muc>'}.
    """
    def _b(buoc: str, ty_le: float, tin: str) -> None:
        if bao is not None:
            bao(buoc, ty_le, tin)

    _b("chon_chuoi", 0.05, "Đang xem ca chụp có những chuỗi nào…")
    chon = survey(thu_muc)
    for mod, duong_dan in (chon_tay or {}).items():
        chon[mod] = {"dir": Path(duong_dan)}

    thieu = [m for m in CHUOI if m not in chon]
    if thieu:
        ten = ", ".join(TEN_VIET[m] for m in thieu)
        raise SystemExit(
            f"Ca này không có chuỗi {ten}. Model cần đủ bốn chuỗi T1, "
            "T1 sau tiêm thuốc, T2 và T2 FLAIR nên không chạy được ca này."
        )

    ra.mkdir(parents=True, exist_ok=True)
    tam = ra / "_tam"
    tam.mkdir(exist_ok=True)

    _b("doi_dinh_dang", 0.10, "Đang đổi ảnh sang định dạng làm việc…")
    nii: dict[str, Path] = {}
    for i, mod in enumerate(CHUOI):
        nii[mod] = dcm_to_nifti(chon[mod]["dir"], tam / "nii", mod)
        _b("doi_dinh_dang", 0.10 + 0.03 * (i + 1), f"Đã đọc chuỗi {TEN_VIET[mod]}")

    _b("dong_dang_ky", 0.25, "Đang chồng khít bốn chuỗi lên nhau…")
    nen = resample_iso(sitk.ReadImage(str(nii["t1c"])))
    anh = {"t1c": nen}
    for i, mod in enumerate(["t2f", "t1n", "t2w"]):
        anh[mod] = register(sitk.ReadImage(str(nii[mod])), nen)
        _b("dong_dang_ky", 0.25 + 0.05 * (i + 1), f"Đã chồng khít {TEN_VIET[mod]}")

    _b("tach_so", 0.45, "Đang tách sọ… bước này lâu, xin chờ.")
    mask = _tach_so(anh["t1c"], tam, thiet_bi)
    mask = sitk.Cast(mask > 0, sitk.sitkFloat32)
    # HD-BET ghi mask qua float32 nen ma tran huong lech ~1e-7 so voi anh goc,
    # vuot dung sai 1e-6 cua SimpleITK -> "Inputs do not occupy the same physical
    # space". Cung mot luoi diem nen chi can ap lai thong tin khong gian.
    if mask.GetSize() == anh["t1c"].GetSize():
        mask.CopyInformation(anh["t1c"])
    else:
        mask = sitk.Resample(mask, anh["t1c"], sitk.Transform(),
                             sitk.sitkNearestNeighbor, 0.0, sitk.sitkFloat32)

    _b("ghi_chuoi", 0.60, "Đang ghi bốn chuỗi đã xử lý…")
    for mod in CHUOI:
        x = sitk.Cast(anh[mod], sitk.sitkFloat32) * mask
        sitk.WriteImage(x, str(ra / f"{ten_ca}-{mod}.nii.gz"))

    return ra
