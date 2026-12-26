"""Tiền xử lý thư mục DICOM THÔ của máy chụp -> 4 chuỗi đúng định dạng model cần.

Vì sao tách riêng khỏi chay_ai.py: bước này kéo theo SimpleITK, dcm2niix và
HD-BET — nặng hơn hẳn phần còn lại. Để riêng thì PyInstaller dễ gói, và khi gỡ
lỗi cũng chạy thử được một mình.

Năm bước, giống hệt `neuroview/preprocess_dicom.py`:

  1. Chọn đúng 4 chuỗi T1 / T1c / T2 / FLAIR trong hàng chục chuỗi của một ca
  2. DICOM -> NIfTI              (dcm2niix)
  3. Đồng đăng ký 3 chuỗi về T1c (SimpleITK, rigid 6 bậc tự do)
  4. Resample 1mm đẳng hướng
  5. Tách sọ                     (HD-BET) — áp chung một mask cho cả 4 chuỗi

Khác một chỗ: HD-BET gọi THẲNG bằng API Python chứ không qua lệnh `hd-bet`.
Bản đóng gói không có lệnh đó, và gọi thẳng thì không phải bật một tiến trình
python thứ hai.
"""
from __future__ import annotations

from pathlib import Path
from typing import Callable

import SimpleITK as sitk

# Các hàm chọn chuỗi / đổi định dạng dùng chung với bản chạy tay, không chép lại:
# sửa một chỗ thì cả hai đường đều đổi theo.
from neuroview.preprocess_dicom import (
    dcm_to_nifti,
    normalize,
    register,
    resample_iso,
    survey,
)

CHUOI = ["t2f", "t1n", "t1c", "t2w"]

# Tên tiếng Việt để hiện lên màn hình cho bác sĩ đọc.
TEN_VIET = {
    "t1n": "T1",
    "t1c": "T1 sau tiêm thuốc",
    "t2w": "T2",
    "t2f": "T2 FLAIR",
}


def khao_sat(thu_muc: Path) -> dict:
    """Quét một thư mục thô, trả về 4 chuỗi máy định dùng và các chuỗi thay thế.

    Trả về dạng thuần JSON để Electron đẩy thẳng ra màn hình cho bác sĩ xác nhận.
    Bước chọn chuỗi là chỗ duy nhất có thể sai âm thầm: ca nào không có T1 thường
    thì máy vớ lấy một chuỗi T1 khác, chạy đến cuối mới biết kết quả hỏng.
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
    """Thư mục chứa trọng số của HD-BET kèm trong bản cài.

    Trả về None khi chạy từ mã nguồn — lúc đó dùng thư mục mặc định của HD-BET
    trong thư mục người dùng, không cần đóng gói gì.
    """
    import sys

    goc = getattr(sys, "_MEIPASS", None)
    if goc is None:
        return None
    p = Path(goc) / "hd_bet_params" / "release_2.0.0"
    return p if p.is_dir() else None


def _tach_so(t1c: sitk.Image, tam: Path, thiet_bi: str) -> sitk.Image:
    """HD-BET trên T1c -> mask não 0/1, gọi thẳng bằng API Python.

    Chạy CPU thì tắt TTA: HD-BET khuyến nghị vậy, nó bỏ 8 lần suy luận lặp lại
    nên nhanh hơn hẳn mà mask gần như không đổi (đã đo: lệch 0,0% thể tích).
    """
    import torch

    # PHẢI trỏ đường dẫn trọng số TRƯỚC khi nạp hd_bet_prediction: module đó làm
    # `from HD_BET.paths import folder_with_parameter_files`, tức là chép giá trị
    # ngay lúc nạp. Sửa sau thì không còn tác dụng.
    # Mặc định HD-BET tìm trọng số ở ~/hd-bet_params và tự tải về nếu thiếu —
    # máy bệnh viện không có mạng, phải kèm sẵn trong bản cài.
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
    """Chạy cả 5 bước. Trả về thư mục chứa 4 file NIfTI đã sẵn sàng cho model.

    `chon_tay` là các chuỗi bác sĩ tự chọn để đè lên trên lựa chọn của máy,
    dạng {'t1n': '<duong dan thu muc>'}.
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
    # HD-BET ghi mask qua float32 nên ma trận hướng lệch ~1e-7 so với ảnh gốc,
    # vượt dung sai 1e-6 của SimpleITK -> "Inputs do not occupy the same physical
    # space". Cùng một lưới điểm nên chỉ cần áp lại thông tin không gian.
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
