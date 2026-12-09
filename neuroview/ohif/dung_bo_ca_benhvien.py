"""Dung bo ca benh vien da tien xu ly de gui thay xem tren phan mem.

Thay Tinh yeu cau 14/09/2026: gui tat ca cac ca, ban DA QUA XU LY, len Google Drive.

Moi ca ra mot thu muc DICOM keo tha thang vao phan mem duoc (Tep -> Mo anh tren
may -> Chon thu muc):

    <ra>/<Ten_ca>/01_t1n  02_t1c  03_t2w  04_t2f  99_seg

Nguon la `hospital_work/<ca>/*.nii.gz` — file NIfTI da qua tien xu ly (chon 4
chuoi, dong dang ky ve t1c, resample 1mm dang huong, tach so bang HD-BET).

KHU DINH DANH: file NIfTI khong con the DICOM nao cua may chup, nen ban sinh ra
o day khong mang thong tin benh nhan. Ten hien trong phan mem la ten minh dat
ben duoi. Da tach so nen cung khong dung lai duoc khuon mat.

    python ohif/dung_bo_ca_benhvien.py --ra report/gui_thay_ca_benhvien
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NGUON = ROOT / "hospital_work"

# Ten ca -> mo ta hien trong phan mem. Khong dung ten that cua benh nhan.
CHAN_DOAN = {
    "Glioblastoma_1": "U nguyên bào thần kinh đệm (glioblastoma)",
    "Glioma_1": "U thần kinh đệm (glioma)",
    "Meningoma_1": "U màng não (meningioma)",
    "Meningoma_2": "U màng não (meningioma)",
    "Adenoma_1": "U tuyến yên (adenoma)",
    "Macroadenoma_1": "U tuyến yên lớn (macroadenoma)",
    "Hemangioblastoma_1": "U nguyên bào mạch máu (hemangioblastoma)",
    "Carvenoma": "U mạch thể hang (cavernoma)",
}

# Mask dung lam ket qua phan doan. Moi ca co hai file mask nam canh nhau; lay
# ban cua model huan luyen tren GLI+MEN vi no la ban moi nhat.
DUOI_MASK = "-seg-gli-men.nii.gz"


def chay(lenh: list[str], bat_buoc: bool = True) -> bool:
    """Chay mot buoc. Tra ve True neu xong.

    Buoc sinh mask co the hong that su: model khong tim thay gi trong mot so ca
    (u tuyen yen chang han, no khong nam trong pham vi model duoc huan luyen).
    Truong hop do khong duoc lam dung ca me — bao ra roi di tiep.
    """
    # Script con in chan doan co dau tieng Viet. Khi bi capture_output thi Windows
    # dat stdout cua no theo bang ma cp1252 -> UnicodeEncodeError, chet ngay dong
    # print dau tien va ca me dung lai. Ep con chay o che do UTF-8.
    moi_truong = dict(os.environ, PYTHONUTF8="1", PYTHONIOENCODING="utf-8")
    ket = subprocess.run(lenh, cwd=ROOT, text=True, encoding="utf-8",
                         errors="replace", capture_output=True, env=moi_truong)
    for d in (ket.stdout + ket.stderr).splitlines():
        if d.strip():
            print("   ", d.rstrip())
    if ket.returncode == 0:
        return True
    if bat_buoc:
        raise SystemExit(f"hong o buoc: {' '.join(lenh)}")
    return False


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ra", default="report/gui_thay_ca_benhvien")
    ap.add_argument("--ca", default="", help="chi lam mot ca")
    args = ap.parse_args()

    ra = (ROOT / args.ra).resolve()
    ra.mkdir(parents=True, exist_ok=True)

    ten_ca = [args.ca] if args.ca else sorted(CHAN_DOAN)
    # So thu tu benh nhan phai lay theo danh sach day du, khong lay theo vong lap:
    # chay lai mot ca le bang --ca ma danh so tu 1 thi hai ca khac nhau cung mang
    # ma BV-01, phan mem se gop chung vao mot benh nhan.
    thu_tu = {t: i for i, t in enumerate(sorted(CHAN_DOAN), 1)}
    khong_co_mask: list[str] = []
    for ten in ten_ca:
        i = thu_tu[ten]
        cd = NGUON / ten
        mask = cd / f"{ten}{DUOI_MASK}"
        if not cd.is_dir():
            print(f"!! bo qua {ten}: khong co thu muc nguon")
            continue
        if not mask.is_file():
            print(f"!! bo qua {ten}: khong co {mask.name}")
            continue

        print(f"\n=== [{i}/{len(thu_tu)}] {ten} ===")
        chay([sys.executable, "ohif/nifti_to_dicom.py",
              "--case", str(cd), "--out", str(ra),
              "--ten-ra", ten,
              "--ten-bn", f"BENH NHAN {i:02d}",
              "--ma-bn", f"BV-{i:02d}",
              "--mo-ta", CHAN_DOAN[ten]])
        if not chay([sys.executable, "ohif/nifti_to_seg.py",
                     "--thu-muc-nguon", str(cd),
                     "--thu-muc-dicom", str(ra / ten),
                     "--mask", str(mask)], bat_buoc=False):
            khong_co_mask.append(ten)

    print(f"\nXong. Ket qua o {ra}")
    if khong_co_mask:
        print("Ca khong co chuoi phan doan (model khong tim thay gi):")
        for t in khong_co_mask:
            print("   ", t)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
