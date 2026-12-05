"""Nhap ca u nao CONG KHAI (Medical Segmentation Decathlon, Task01_BrainTumour) vao Orthanc de thu AI.

Nguon: http://medicaldecathlon.com — du lieu BraTS 2016/2017 da khử danh tinh, giay phep CC-BY-SA 4.0
(trich dan: Antonelli et al., Nature Communications 2022). Anh da dong luoi, tach so, 1 mm; moi file la
mang 4D (240x240x155x4) theo thu tu kenh: 0 FLAIR, 1 T1w, 2 T1gd (sau tiem), 3 T2w.

Moi ca thanh MOT study 4 chuoi (T1 / T1 sau tiem thuoc / T2 / T2 FLAIR) — dung mo ta ma luat chon chuoi nhan ra.
Ten benh nhan la MA CA (MSD^BRATS001), khong co thong tin ca nhan. KHONG commit du lieu vao repo
(AGENTS.md muc 3) — de ngoai repo, vd. C:\\Denny\\mri\\public_data.

    python tools/import_msd_brats.py --images <imagesTr> --case BRATS_001 --orthanc http://localhost:8042
    python tools/import_msd_brats.py --orthanc http://localhost:8042 --delete     # xoa cac ca MSD da nhap

Gan anh u nao vao MOT CA CO SAN cua RIS (de bam "Xem anh" tu RIS sang OHIF la co AI Panel chay duoc). Them 4 chuoi vao
CHINH study do (giu nguyen ma/ten benh nhan, ngay chup, chuoi co san; khong xoa gi):

    python tools/import_msd_brats.py --images <imagesTr> --case BRATS_001 --orthanc http://localhost:8042         --into-study 1.2.826.0.1.3680043.8.498.10000007
    python tools/import_msd_brats.py --orthanc http://localhost:8042 --remove-from-study <uid>   # go lai 4 chuoi da them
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
# (kenh trong file MSD, mo ta chuoi, so chuoi)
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
        # Lay dinh danh tu CHINH study cua RIS: ma/ten benh nhan va gio chup phai khop de OHIF gom chung mot ca.
        st = _find_study(base, a.into_study, required=False)
        study_uid = a.into_study
        if st is not None:
            pid = st["PatientMainDicomTags"]["PatientID"]
            pname = st["PatientMainDicomTags"]["PatientName"]
            tags = st["MainDicomTags"]
            when = dt.datetime.strptime(tags["StudyDate"] + (tags.get("StudyTime") or "090000")[:6], "%Y%m%d%H%M%S")
            study_desc = tags.get("StudyDescription", STUDY_DESC)
            # Da gan roi thi dung (chay lai script khong lam nhan doi chuoi); muon doi anh: --remove-from-study truoc.
            for sid in st["Series"]:
                se = requests.get(f"{base}/series/{sid}", timeout=30).json()
                first = requests.get(f"{base}/instances/{se['Instances'][0]}/simplified-tags", timeout=30).json()
                if str(first.get("Manufacturer", "")).startswith(CONVERTED_MANUFACTURER):
                    sys.exit(f"Study {study_uid} da co anh u nao gan vao roi — bo qua. "
                             f"Muon thay anh: chay --remove-from-study {study_uid} truoc.")
            # Noi tiep so chuoi co san (tranh trung so chuoi trong cung study).
            used = [int(requests.get(f"{base}/series/{sid}", timeout=30).json()["MainDicomTags"].get("SeriesNumber") or 0)
                    for sid in st["Series"]]
            first_no = max(used + [0]) + 1
        else:
            # Study chua co tren Orthanc (may moi): tao moi voi UID cua RIS + ma/ten BN GIA do ban dat.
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
        when = dt.datetime(2017, 1, 1, 9, 0, 0)        # ngay gia, khong phai ngay chup that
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
