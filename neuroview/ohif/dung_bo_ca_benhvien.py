"""Dựng bộ ca bệnh viện đã tiền xử lý để gửi thầy xem trên phần mềm.

Thầy Tinh yêu cầu 14/09/2026: gửi tất cả các ca, bản ĐÃ QUA XỬ LÝ, lên Google Drive.

Mỗi ca ra một thư mục DICOM kéo thả thẳng vào phần mềm được (Tệp -> Mở ảnh trên
máy -> Chọn thư mục):

    <ra>/<Ten_ca>/01_t1n  02_t1c  03_t2w  04_t2f  99_seg

Nguồn là `hospital_work/<ca>/*.nii.gz` — file NIfTI đã qua tiền xử lý (chọn 4
chuỗi, đồng đăng ký về t1c, resample 1mm đẳng hướng, tách sọ bằng HD-BET).

KHỬ ĐỊNH DANH: file NIfTI không còn thẻ DICOM nào của máy chụp, nên bản sinh ra
ở đây không mang thông tin bệnh nhân. Tên hiện trong phần mềm là tên mình đặt
bên dưới. Đã tách sọ nên cũng không dựng lại được khuôn mặt.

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

# Tên ca -> mô tả hiện trong phần mềm. Không dùng tên thật của bệnh nhân.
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

# Mask dùng làm kết quả phân đoạn. Mỗi ca có hai file mask nằm cạnh nhau; lấy
# bản của model huấn luyện trên GLI+MEN vì nó là bản mới nhất.
DUOI_MASK = "-seg-gli-men.nii.gz"


def chay(lenh: list[str], bat_buoc: bool = True) -> bool:
    """Chạy một bước. Trả về True nếu xong.

    Bước sinh mask có thể hỏng thật sự: model không tìm thấy gì trong một số ca
    (u tuyến yên chẳng hạn, nó không nằm trong phạm vi model được huấn luyện).
    Trường hợp đó không được làm dừng cả mẻ — báo ra rồi đi tiếp.
    """
    # Script con in chẩn đoán có dấu tiếng Việt. Khi bị capture_output thì Windows
    # đặt stdout của nó theo bảng mã cp1252 -> UnicodeEncodeError, chết ngay dòng
    # print đầu tiên và cả mẻ dừng lại. Ép con chạy ở chế độ UTF-8.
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
    # Số thứ tự bệnh nhân phải lấy theo danh sách đầy đủ, không lấy theo vòng lặp:
    # chạy lại một ca lẻ bằng --ca mà đánh số từ 1 thì hai ca khác nhau cùng mang
    # mã BV-01, phần mềm sẽ gộp chúng vào một bệnh nhân.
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
