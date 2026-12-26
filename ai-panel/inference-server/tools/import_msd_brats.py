"""Nhập ca u não CÔNG KHAI (Medical Segmentation Decathlon, Task01_BrainTumour) vào Orthanc để thử AI.

Nguồn: http://medicaldecathlon.com — dữ liệu BraTS 2016/2017 đã khử danh tính, giấy phép CC-BY-SA 4.0
(trích dẫn: Antonelli et al., Nature Communications 2022). Ảnh đã đồng lưới, tách sọ, 1 mm; mỗi file là
mảng 4D (240x240x155x4) theo thứ tự kênh: 0 FLAIR, 1 T1w, 2 T1gd (sau tiêm), 3 T2w.

Mỗi ca thành MỘT study 4 chuỗi (T1 / T1 sau tiêm thuốc / T2 / T2 FLAIR) — đúng mô tả mà luật chọn chuỗi nhận ra.
Tên bệnh nhân là MÃ CA (MSD^BRATS001), không có thông tin cá nhân. KHÔNG commit dữ liệu vào repo
(AGENTS.md mục 3) — để ngoài repo, vd. C:\\Denny\\mri\\public_data.

    python tools/import_msd_brats.py --images <imagesTr> --case BRATS_001 --orthanc http://localhost:8042
    python tools/import_msd_brats.py --orthanc http://localhost:8042 --delete     # xóa các ca MSD đã nhập

Gắn ảnh u não vào MỘT CA CÓ SẴN của RIS (để bấm "Xem ảnh" từ RIS sang OHIF là có AI Panel chạy được). Thêm 4 chuỗi vào
CHÍNH study đó (giữ nguyên mã/tên bệnh nhân, ngày chụp, chuỗi có sẵn; không xóa gì):

    python tools/import_msd_brats.py --images <imagesTr> --case BRATS_001 --orthanc http://localhost:8042         --into-study 1.2.826.0.1.3680043.8.498.10000007
    python tools/import_msd_brats.py --orthanc http://localhost:8042 --remove-from-study <uid>   # gỡ lại 4 chuỗi đã thêm
"""
from __future__ import annotations

import argparse
import datetime as dt
import sys
import tempfile
from pathlib import Path

import nibabel as nib
import numpy as np
import requests
from pydicom.uid import generate_uid

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from neuroview.nifti_to_dicom import convert_series  # noqa: E402

STUDY_DESC = "MSD BrainTumour (du lieu cong khai CC-BY-SA, khong phai benh nhan cua he thong)"
# (kênh trong file MSD, mô tả chuỗi, số chuỗi)
CHANNELS = [(1, "T1", 1), (2, "T1 sau tiêm thuốc", 2), (3, "T2", 3), (0, "T2 FLAIR", 4)]


CONVERTED_MANUFACTURER = "NeuroView (converted"


def _find_study(base: str, uid: str, required: bool = True) -> dict | None:
    for st in requests.get(f"{base}/studies", params={"expand": "true"}, timeout=30).json():
        if st["MainDicomTags"].get("StudyInstanceUID") == uid:
            return st
    if required:
        sys.exit(f"Khong thay study {uid} tren Orthanc")
    return None


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--images", type=Path, help="thu muc imagesTr")
    ap.add_argument("--case", help="vd. BRATS_001")
    ap.add_argument("--orthanc", required=True)
    ap.add_argument("--delete", action="store_true")
    ap.add_argument("--into-study", metavar="UID", help="them 4 chuoi vao study nay (co san tren Orthanc) thay vi tao study moi")
    ap.add_argument("--patient-id", help="chi dung khi --into-study chua ton tai: tao study moi voi ma BN nay (vd. BN2608650)")
    ap.add_argument("--patient-name", help="nhu tren: ten BN dang DICOM, vd. 'Nguyen^Thi Ngoc Anh' (ten GIA)")
    ap.add_argument("--study-date", help="nhu tren: ngay chup YYYYMMDD (mac dinh hom nay)")
    ap.add_argument("--remove-from-study", metavar="UID", help="xoa cac chuoi do --into-study da them (nhan qua Manufacturer)")
    a = ap.parse_args()
    base = a.orthanc.rstrip("/")

    if a.delete:
        n = 0
        for st in requests.get(f"{base}/studies", params={"expand": "true"}, timeout=30).json():
            if st["MainDicomTags"].get("StudyDescription", "").startswith("MSD BrainTumour"):
                requests.delete(f"{base}/studies/{st['ID']}", timeout=120).raise_for_status()
                n += 1
        print(f"Da xoa {n} ca MSD")
        return

    if a.remove_from_study:
        st = _find_study(base, a.remove_from_study)
        n = 0
        for sid in st["Series"]:
            se = requests.get(f"{base}/series/{sid}", timeout=30).json()
            inst = requests.get(f"{base}/instances/{se['Instances'][0]}/simplified-tags", timeout=30).json()
            if str(inst.get("Manufacturer", "")).startswith(CONVERTED_MANUFACTURER):
                requests.delete(f"{base}/series/{sid}", timeout=120).raise_for_status()
                n += 1
        print(f"Da xoa {n} chuoi. (Ket qua AI da luu trong work/analyses khong bi xoa — chay lai AI neu them anh khac.)")
        return

    if not (a.images and a.case):
        ap.error("can --images va --case")
    src = a.images / f"{a.case}.nii.gz"
    img = nib.load(str(src))
    data = np.asanyarray(img.dataobj)
    assert data.ndim == 4 and data.shape[3] == 4, f"khong phai mang 4D 4 kenh: {data.shape}"
    first_no = 1
    if a.into_study:
        # Lấy định danh từ CHÍNH study của RIS: mã/tên bệnh nhân và giờ chụp phải khớp để OHIF gom chung một ca.
        st = _find_study(base, a.into_study, required=False)
        study_uid = a.into_study
        if st is not None:
            pid = st["PatientMainDicomTags"]["PatientID"]
            pname = st["PatientMainDicomTags"]["PatientName"]
            tags = st["MainDicomTags"]
            when = dt.datetime.strptime(tags["StudyDate"] + (tags.get("StudyTime") or "090000")[:6], "%Y%m%d%H%M%S")
            study_desc = tags.get("StudyDescription", STUDY_DESC)
            # Đã gắn rồi thì dừng (chạy lại script không làm nhân đôi chuỗi); muốn đổi ảnh: --remove-from-study trước.
            for sid in st["Series"]:
                se = requests.get(f"{base}/series/{sid}", timeout=30).json()
                first = requests.get(f"{base}/instances/{se['Instances'][0]}/simplified-tags", timeout=30).json()
                if str(first.get("Manufacturer", "")).startswith(CONVERTED_MANUFACTURER):
                    sys.exit(f"Study {study_uid} da co anh u nao gan vao roi — bo qua. "
                             f"Muon thay anh: chay --remove-from-study {study_uid} truoc.")
            # Nối tiếp số chuỗi có sẵn (tránh trùng số chuỗi trong cùng study).
            used = [int(requests.get(f"{base}/series/{sid}", timeout=30).json()["MainDicomTags"].get("SeriesNumber") or 0)
                    for sid in st["Series"]]
            first_no = max(used + [0]) + 1
        else:
            # Study chưa có trên Orthanc (máy mới): tạo mới với UID của RIS + mã/tên BN GIẢ do bạn đặt.
            if not (a.patient_id and a.patient_name):
                sys.exit(f"Study {study_uid} chua co tren Orthanc: can them --patient-id va --patient-name de tao moi.")
            pid, pname = a.patient_id, a.patient_name
            day = a.study_date or dt.date.today().strftime("%Y%m%d")
            when = dt.datetime.strptime(day, "%Y%m%d").replace(hour=9)
            study_desc = "MRI so nao (anh nghien cuu cong khai MSD, khong phai benh nhan cua he thong)"
            print(f"Study chua co -> tao moi cho {pid} / {pname}")
    else:
        study_uid = generate_uid()
        pid = "MSD-" + a.case.replace("_", "")
        pname = "MSD^" + a.case.replace("_", "")
        when = dt.datetime(2017, 1, 1, 9, 0, 0)        # ngày giả, không phải ngày chụp thật
        study_desc = STUDY_DESC

    with tempfile.TemporaryDirectory() as tmp:
        files: list[Path] = []
        for ch, desc, no in CHANNELS:
            vol = nib.Nifti1Image(np.ascontiguousarray(data[..., ch]).astype(np.float32), img.affine)
            vol.header.set_zooms(img.header.get_zooms()[:3])
            p = Path(tmp) / f"{no}.nii.gz"
            nib.save(vol, str(p))
            out = Path(tmp) / f"s{no}"
            n = convert_series(p, out, study_uid, pid, pname, desc, first_no + no - 1, when, study_desc=study_desc)
            print(f"  {desc}: {n} lat")
            files += sorted(out.glob("*.dcm"))
        for f in files:
            requests.post(f"{base}/instances", data=f.read_bytes(), timeout=60,
                          headers={"Content-Type": "application/dicom"}).raise_for_status()
    print(f"Da day {len(files)} tep len Orthanc. StudyInstanceUID = {study_uid}")


if __name__ == "__main__":
    main()
