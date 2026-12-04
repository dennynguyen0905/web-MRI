"""Sinh mot ca MRI NHAN TAO (phantom) gom du 4 chuoi T1/T1c/T2/FLAIR de thu duong ong, roi day len Orthanc.

KHONG phai du lieu benh nhan, KHONG co y nghia lam sang: "nao" la mot elip, "u" la mot khoi cau sang hon.
Muc dich duy nhat: kiem tra PACS -> chon chuoi -> GPU -> DICOM SEG -> PACS chay thong, khi chua co
ca BraTS that (xem README, muc "Kiem thu"). Ket qua model tren phantom KHONG dang tin.

    python tools/make_synthetic_study.py --orthanc http://localhost:8042          # day len Orthanc
    python tools/make_synthetic_study.py --out ./phantom                          # chi ghi ra thu muc
    python tools/make_synthetic_study.py --orthanc http://localhost:8042 --delete  # xoa ca phantom khoi Orthanc
"""
from __future__ import annotations

import argparse
import datetime as dt
from pathlib import Path

import numpy as np
import pydicom
import requests
from pydicom.dataset import FileDataset, FileMetaDataset
from pydicom.uid import ExplicitVRLittleEndian, generate_uid

MR_STORAGE = "1.2.840.10008.5.1.4.1.1.4"
DESC = "PHANTOM TONG HOP - khong phai benh nhan"
# (ten chuoi, SeriesNumber, do sang nen, do sang u, co thuoc doi quang)
SERIES = [
    ("T1", 1, 0.55, 0.45, False),
    ("T1 sau tiem thuoc", 2, 0.55, 0.95, True),
    ("T2", 3, 0.50, 0.85, False),
    ("T2 FLAIR", 4, 0.45, 0.95, False),
]
# Luoi 1 mm, 160x192x144 (Rows*Cols = 30720, chia het cho 8)
NX, NY, NZ = 192, 160, 144


def phantom(base: float, tumor: float, seed: int) -> np.ndarray:
    """(NZ, NY, NX) uint16: nao hinh elip (ngoai nao = 0 vi 'da tach so'), mot khoi cau bat thuong."""
    rng = np.random.default_rng(seed)
    z, y, x = np.mgrid[0:NZ, 0:NY, 0:NX].astype(np.float32)
    brain = (((x - NX / 2) / 70) ** 2 + ((y - NY / 2) / 58) ** 2 + ((z - NZ / 2) / 55) ** 2) < 1
    blob = ((x - 120) ** 2 + (y - 80) ** 2 + (z - 80) ** 2) < 14 ** 2
    img = np.zeros((NZ, NY, NX), np.float32)
    img[brain] = base + 0.04 * rng.standard_normal(int(brain.sum()))
    img[blob & brain] = tumor + 0.04 * rng.standard_normal(int((blob & brain).sum()))
    return (np.clip(img, 0, 1) * 1000).astype(np.uint16)


def build(out: Path, study_uid: str) -> list[Path]:
    files: list[Path] = []
    today = dt.date.today().strftime("%Y%m%d")
    frame_uid = generate_uid()
    for si, (name, number, base, tumor, ce) in enumerate(SERIES):
        vol = phantom(base, tumor, seed=si)
        series_uid = generate_uid()
        for k in range(NZ):
            meta = FileMetaDataset()
            meta.MediaStorageSOPClassUID = MR_STORAGE
            sop = generate_uid()
            meta.MediaStorageSOPInstanceUID = sop
            meta.TransferSyntaxUID = ExplicitVRLittleEndian
            meta.ImplementationClassUID = generate_uid()
            ds = FileDataset(None, {}, file_meta=meta, preamble=b"\0" * 128)
            ds.SOPClassUID, ds.SOPInstanceUID = MR_STORAGE, sop
            ds.PatientName, ds.PatientID = "PHANTOM^TONGHOP", "PHANTOM-0001"
            ds.PatientBirthDate, ds.PatientSex = "", "O"
            ds.StudyInstanceUID, ds.SeriesInstanceUID = study_uid, series_uid
            ds.StudyDescription, ds.SeriesDescription = DESC, name
            ds.StudyDate = ds.SeriesDate = ds.ContentDate = today
            ds.StudyTime = ds.SeriesTime = ds.ContentTime = "120000"
            ds.AccessionNumber, ds.StudyID = "PHANTOM", "1"
            ds.Modality, ds.SeriesNumber, ds.InstanceNumber = "MR", number, k + 1
            if ce:
                ds.ContrastBolusAgent = "PHANTOM-GD"
            ds.SliceThickness = ds.SpacingBetweenSlices = 1.0
            ds.PixelSpacing = [1.0, 1.0]
            ds.ImageOrientationPatient = [1, 0, 0, 0, 1, 0]
            ds.ImagePositionPatient = [0.0, 0.0, float(k)]
            ds.FrameOfReferenceUID = frame_uid
            ds.Rows, ds.Columns = NY, NX
            ds.SamplesPerPixel, ds.PhotometricInterpretation = 1, "MONOCHROME2"
            ds.BitsAllocated = ds.BitsStored = 16
            ds.HighBit, ds.PixelRepresentation = 15, 0
            ds.PixelData = vol[k].tobytes()
            ds.is_little_endian, ds.is_implicit_VR = True, False
            p = out / f"{number:02d}_{si}" / f"{k:04d}.dcm"
            p.parent.mkdir(parents=True, exist_ok=True)
            ds.save_as(str(p))
            files.append(p)
    return files


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--orthanc", help="URL Orthanc de day len / xoa")
    ap.add_argument("--out", type=Path, default=Path("phantom"))
    ap.add_argument("--delete", action="store_true", help="xoa cac ca phantom (mo ta bat dau bang 'PHANTOM TONG HOP')")
    a = ap.parse_args()

    if a.delete:
        base = a.orthanc.rstrip("/")
        n = 0
        for st in requests.get(f"{base}/studies", params={"expand": "true"}, timeout=30).json():
            if st["MainDicomTags"].get("StudyDescription", "").startswith("PHANTOM TONG HOP"):
                requests.delete(f"{base}/studies/{st['ID']}", timeout=60).raise_for_status()
                n += 1
        print(f"Da xoa {n} ca phantom")
        return

    uid = generate_uid()
    files = build(a.out, uid)
    print(f"Da sinh {len(files)} tep, StudyInstanceUID = {uid}")
    if a.orthanc:
        base = a.orthanc.rstrip("/")
        for f in files:
            requests.post(f"{base}/instances", data=f.read_bytes(), timeout=60,
                          headers={"Content-Type": "application/dicom"}).raise_for_status()
        print("Da day len Orthanc")


if __name__ == "__main__":
    main()
