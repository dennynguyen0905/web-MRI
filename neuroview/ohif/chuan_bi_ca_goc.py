"""Chuan bi ca chup GOC cua benh vien de demo tren phan mem.

Vi sao can: thu muc `ohif/dicom_benhvien` dang dung de demo KHONG phai anh goc.
No la DICOM sinh nguoc tu file NIfTI da qua tien xu ly — da chon 4 chuoi, dong
dang ky, resample 1mm dang huong va tach so. Nhin len man hinh no giong het mot
ca cua bo du lieu BraTS: bon chuoi bang nhau chan chan, nen den, khong con so.
Thay Tinh nhin phat ra ngay va yeu cau 04/09/2026 chay lai demo bang file goc.

Script nay lam ba viec:

  1. Giai nen ca goc tu `AI MRI 2026/*.zip`
  2. **Khu dinh danh** — xem phan CAN_XOA ben duoi, ca goc con nguyen ten bac si
     gioi thieu, ten khoa, so ho so, ngay sinh va toan bo the rieng cua Siemens
  3. Dua mask AI ve dung luoi diem anh cua chuoi `t1 3d +c` roi ghi DICOM SEG

Buoc 3 khong phai dang ky lai anh: buoc tien xu ly (`inference/preprocess_dicom.py`)
resample t1c ve 1mm nhung GIU NGUYEN goc toa do va ma tran huong, nen mask van
nam dung khong gian vat ly cua chuoi goc. Chi can lay mau lai theo lang gieng
gan nhat la khop.

    python ohif/chuan_bi_ca_goc.py \
        --zip "AI MRI 2026/Glioblastoma 1.zip" \
        --mask hospital_work/Glioblastoma_1/Glioblastoma_1-seg-gli-men.nii.gz

LUU Y: ket qua chi de tren may nay, chi dung quay demo. Khong day len may chu
dung chung, khong goi vao ban cai .exe.
"""
from __future__ import annotations

import argparse
import shutil
import tempfile
import zipfile
from collections import defaultdict
from pathlib import Path

import highdicom as hd
import numpy as np
import pydicom
import SimpleITK as sitk
from pydicom.uid import generate_uid

from nifti_to_seg import CATEGORY, CHARSET, REGIONS, _hex_to_cielab

ROOT = Path(__file__).resolve().parents[1]
RA_MAC_DINH = ROOT / "ohif" / "dicom_benhvien_goc" / "Ca_BenhVien_01"

# Chuoi dung lam nen cho mask. Phai dung chuoi ma buoc tien xu ly lay lam moc
# (`REF_SERIES = t1c` trong preprocess_dicom.py), neu khong mask se lech.
MO_TA_CHUOI_NEN = "t1 3d +c"

TEN_MOI = "BENH NHAN 01"
MA_MOI = "BV-01"
MO_TA_CA = "Ảnh chụp tại bệnh viện — u nguyên bào thần kinh đệm"

# The phai xoa. Ca nay CHUA duoc khu dinh danh day du: ten benh nhan va ten benh
# vien da bi ma hoa san, nhung ten bac si gioi thieu thi con nguyen chu, va the
# (0012,0062) PatientIdentityRemoved ghi thang la 'NO'.
CAN_XOA = [
    # nguoi
    "ReferringPhysicianName", "PerformingPhysicianName", "OperatorsName",
    "PhysiciansOfRecord", "RequestingPhysician", "NameOfPhysiciansReadingStudy",
    "PatientBirthDate", "PatientSex", "PatientAge", "PatientSize",
    "PatientWeight", "OtherPatientIDs", "OtherPatientNames", "PatientComments",
    "PatientAddress", "PatientTelephoneNumbers",
    # noi chup
    "InstitutionName", "InstitutionAddress", "InstitutionalDepartmentName",
    "StationName",
    # so ho so
    "AccessionNumber", "StudyID", "PerformedProcedureStepID",
    "PerformedProcedureStepDescription", "RequestedProcedureID",
    "ScheduledProcedureStepID", "DeviceSerialNumber",
]


def _phap_tuyen(ds: pydicom.Dataset) -> np.ndarray:
    h = np.array([float(x) for x in ds.ImageOrientationPatient], dtype=float)
    return np.cross(h[:3], h[3:])


def _sap_lat(ds_list: list[pydicom.Dataset]) -> list[pydicom.Dataset]:
    """Sap cac lat theo vi tri that trong khong gian.

    Khong sap theo InstanceNumber: chuoi cua may Siemens co the danh so nguoc
    hoac ngat quang. Chieu vi tri len phap tuyen cua lat cat moi la thu tu that.
    """
    n = _phap_tuyen(ds_list[0])
    return sorted(ds_list, key=lambda d: float(
        np.dot(np.array([float(x) for x in d.ImagePositionPatient]), n)))


def khu_dinh_danh(ds: pydicom.Dataset) -> pydicom.Dataset:
    ds.remove_private_tags()          # the rieng cua Siemens (CSA) co the chua PHI

    ds.PatientName = TEN_MOI
    ds.PatientID = MA_MOI
    ds.StudyDescription = MO_TA_CA
    ds.SpecificCharacterSet = CHARSET

    for ten in CAN_XOA:
        if ten in ds:
            ds.data_element(ten).value = ""

    # Quet not: bat ky the nao con kieu ten nguoi thi xoa.
    for el in ds:
        if el.VR == "PN" and el.keyword not in ("PatientName",):
            el.value = ""

    ds.PatientIdentityRemoved = "YES"
    ds.DeidentificationMethod = "NeuroView: xoa the dinh danh + the rieng"
    return ds


def giai_nen_va_khu(zip_path: Path, ra: Path) -> dict[str, list[Path]]:
    tmp = Path(tempfile.mkdtemp(prefix="ca_goc_"))
    try:
        with zipfile.ZipFile(zip_path) as z:
            z.extractall(tmp)

        if ra.exists():
            shutil.rmtree(ra)
        ra.mkdir(parents=True)

        theo_chuoi: dict[str, list[Path]] = defaultdict(list)
        for f in sorted(tmp.rglob("*.dcm")):
            ds = pydicom.dcmread(str(f))
            mo_ta = str(ds.get("SeriesDescription", "")).strip()
            so = str(ds.get("SeriesNumber", "0"))
            thu_muc = ra / f"{so}_{_don(mo_ta)}"
            thu_muc.mkdir(exist_ok=True)
            dich = thu_muc / f.name
            khu_dinh_danh(ds).save_as(dich)
            theo_chuoi[mo_ta].append(dich)
        return theo_chuoi
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def _don(s: str) -> str:
    ok = "".join(c if c.isalnum() else "_" for c in s)
    return ok.strip("_")[:28] or "chuoi"


def dung_seg(files: list[Path], mask_path: Path, ra: Path) -> dict:
    """Dua mask ve luoi cua chuoi goc roi ghi DICOM SEG."""
    src = _sap_lat([pydicom.dcmread(str(f)) for f in files])

    rows, cols = int(src[0].Rows), int(src[0].Columns)
    if rows * cols % 8:
        raise SystemExit(
            f"{rows}x{cols} = {rows * cols} diem anh moi lat, khong chia het cho "
            "8. File SEG nhi phan ghi moi diem anh mot bit va cac lat noi lien "
            "nhau khong dem, nen thu vien doc DICOM cua trinh duyet se doc lech "
            "bit tu lat thu hai. Phai dem them cot nhu ham dem_cho_chan_8.")

    # Doc lai chinh cac file da sap, de thu tu lat cua khoi anh trung dung thu
    # tu minh se truyen cho highdicom.
    doc = sitk.ImageSeriesReader()
    doc.SetFileNames([str(f) for f in
                      [Path(d.filename) for d in src]])
    nen = doc.Execute()

    mask = sitk.ReadImage(str(mask_path))
    dem_goc = {n: int((sitk.GetArrayFromImage(mask) == n).sum())
               for n, *_ in REGIONS}

    # Cung mot he toa do vat ly -> phep bien doi dong nhat. Lang gieng gan nhat
    # de khong sinh ra gia tri nhan trung gian (vi du 1,5 giua nhan 1 va 2).
    lai = sitk.Resample(mask, nen, sitk.Transform(), sitk.sitkNearestNeighbor,
                        0, sitk.sitkUInt8)
    frames = sitk.GetArrayFromImage(lai).astype(np.uint8)

    if frames.shape != (len(src), rows, cols):
        raise SystemExit(f"kich thuoc lech: {frames.shape} vs "
                         f"{(len(src), rows, cols)}")

    co = [n for n, *_ in REGIONS if int((frames == n).sum()) > 0]
    if not co:
        raise SystemExit("mask rong sau khi doi luoi")

    # DICOM SEG bat buoc so hieu vung lien tuc 1..N.
    danh_lai = {cu: i + 1 for i, cu in enumerate(co)}
    moi = np.zeros_like(frames)
    for cu, m in danh_lai.items():
        moi[frames == cu] = m

    mo_ta = []
    for num, nhan, ma, mau in REGIONS:
        if num not in danh_lai:
            continue
        mo_ta.append(hd.seg.SegmentDescription(
            segment_number=danh_lai[num],
            segment_label=nhan,
            segmented_property_category=CATEGORY,
            segmented_property_type=ma,
            algorithm_type=hd.seg.SegmentAlgorithmTypeValues.AUTOMATIC,
            algorithm_identification=hd.AlgorithmIdentificationSequence(
                name="SegResNetDS", version="1.0",
                family=pydicom.sr.coding.Code("113456", "DCM",
                                              "Artificial Intelligence"),
            ),
            display_color=_hex_to_cielab(mau),
        ))

    seg = hd.seg.Segmentation(
        source_images=src,
        pixel_array=moi,
        segmentation_type=hd.seg.SegmentationTypeValues.BINARY,
        segment_descriptions=mo_ta,
        series_instance_uid=generate_uid(),
        series_number=99,
        sop_instance_uid=generate_uid(),
        instance_number=1,
        manufacturer="NeuroView",
        manufacturer_model_name="SegResNetDS (MONAI Auto3DSeg)",
        software_versions="2.5",
        device_serial_number="0001",
        series_description="Phân đoạn tự động bằng AI",
        content_description="Ba vùng u não do model sinh ra",
        content_creator_name="NeuroView",
        omit_empty_frames=True,
    )
    seg.SpecificCharacterSet = CHARSET
    for item in seg.SegmentSequence:
        item.SpecificCharacterSet = CHARSET

    ra.parent.mkdir(parents=True, exist_ok=True)
    ra.mkdir(exist_ok=True)
    dich = ra / "seg.dcm"
    seg.save_as(dich)

    sp = nen.GetSpacing()
    the_tich_o = float(sp[0] * sp[1] * sp[2])
    return {
        "file": dich,
        "kb": dich.stat().st_size // 1024,
        "spacing": sp,
        "vung": {nhan: (dem_goc[num],
                        int((frames == num).sum()),
                        int((frames == num).sum()) * the_tich_o)
                 for num, nhan, _, _ in REGIONS if num in danh_lai},
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", required=True, type=Path)
    ap.add_argument("--mask", required=True, type=Path)
    ap.add_argument("--ra", type=Path, default=RA_MAC_DINH)
    args = ap.parse_args()

    print("Giai nen va khu dinh danh...")
    theo_chuoi = giai_nen_va_khu(args.zip, args.ra)
    tong = sum(len(v) for v in theo_chuoi.values())
    print(f"  {len(theo_chuoi)} chuoi, {tong} tep")
    for ten, fs in sorted(theo_chuoi.items()):
        danh = "  <- dung lam nen cho mask" if ten == MO_TA_CHUOI_NEN else ""
        print(f"    {ten:28} {len(fs):>4} lat{danh}")

    if MO_TA_CHUOI_NEN not in theo_chuoi:
        raise SystemExit(f"khong thay chuoi '{MO_TA_CHUOI_NEN}' trong ca nay")

    print("\nDua mask ve luoi cua chuoi goc...")
    r = dung_seg(theo_chuoi[MO_TA_CHUOI_NEN], args.mask, args.ra / "99_seg")
    print(f"  -> {r['file']}  ({r['kb']} KB)")
    print(f"  buoc luoi: {tuple(round(x, 4) for x in r['spacing'])} mm")
    print(f"\n  {'vung':28} {'diem anh cu':>12} {'diem anh moi':>13} "
          f"{'the tich (mm3)':>15}")
    for nhan, (cu, moi_, tt) in r["vung"].items():
        print(f"  {nhan:28} {cu:>12} {moi_:>13} {tt:>15.0f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
