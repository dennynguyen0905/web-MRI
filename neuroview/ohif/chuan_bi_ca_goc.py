"""Chuẩn bị ca chụp GỐC của bệnh viện để demo trên phần mềm.

Vì sao cần: thư mục `ohif/dicom_benhvien` đang dùng để demo KHÔNG phải ảnh gốc.
Nó là DICOM sinh ngược từ file NIfTI đã qua tiền xử lý — đã chọn 4 chuỗi, đồng
đăng ký, resample 1mm đẳng hướng và tách sọ. Nhìn lên màn hình nó giống hệt một
ca của bộ dữ liệu BraTS: bốn chuỗi bằng nhau chằn chặn, nền đen, không còn sọ.
Thầy Tinh nhìn phát ra ngay và yêu cầu 04/09/2026 chạy lại demo bằng file gốc.

Script này làm ba việc:

  1. Giải nén ca gốc từ `AI MRI 2026/*.zip`
  2. **Khử định danh** — xem phần CAN_XOA bên dưới, ca gốc còn nguyên tên bác sĩ
     giới thiệu, tên khoa, số hồ sơ, ngày sinh và toàn bộ thẻ riêng của Siemens
  3. Đưa mask AI về đúng lưới điểm ảnh của chuỗi `t1 3d +c` rồi ghi DICOM SEG

Bước 3 không phải đăng ký lại ảnh: bước tiền xử lý (`inference/preprocess_dicom.py`)
resample t1c về 1mm nhưng GIỮ NGUYÊN gốc tọa độ và ma trận hướng, nên mask vẫn
nằm đúng không gian vật lý của chuỗi gốc. Chỉ cần lấy mẫu lại theo láng giềng
gần nhất là khớp.

    python ohif/chuan_bi_ca_goc.py \
        --zip "AI MRI 2026/Glioblastoma 1.zip" \
        --mask hospital_work/Glioblastoma_1/Glioblastoma_1-seg-gli-men.nii.gz

LƯU Ý: kết quả chỉ để trên máy này, chỉ dùng quay demo. Không đẩy lên máy chủ
dùng chung, không gói vào bản cài .exe.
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

# Chuỗi dùng làm nền cho mask. Phải đúng chuỗi mà bước tiền xử lý lấy làm mốc
# (preprocess_dicom.py đăng ký các chuỗi khác về t1c), nếu không mask sẽ lệch.
MO_TA_CHUOI_NEN = "t1 3d +c"

TEN_MOI = "BENH NHAN 01"
MA_MOI = "BV-01"
MO_TA_CA = "Ảnh chụp tại bệnh viện — u nguyên bào thần kinh đệm"

# Thẻ phải xóa. Ca này CHƯA được khử định danh đầy đủ: tên bệnh nhân và tên bệnh
# viện đã bị mã hóa sẵn, nhưng tên bác sĩ giới thiệu thì còn nguyên chữ, và thẻ
# (0012,0062) PatientIdentityRemoved ghi thẳng là 'NO'.
CAN_XOA = [
    # người
    "ReferringPhysicianName", "PerformingPhysicianName", "OperatorsName",
    "PhysiciansOfRecord", "RequestingPhysician", "NameOfPhysiciansReadingStudy",
    "PatientBirthDate", "PatientSex", "PatientAge", "PatientSize",
    "PatientWeight", "OtherPatientIDs", "OtherPatientNames", "PatientComments",
    "PatientAddress", "PatientTelephoneNumbers",
    # nơi chụp
    "InstitutionName", "InstitutionAddress", "InstitutionalDepartmentName",
    "StationName",
    # số hồ sơ
    "AccessionNumber", "StudyID", "PerformedProcedureStepID",
    "PerformedProcedureStepDescription", "RequestedProcedureID",
    "ScheduledProcedureStepID", "DeviceSerialNumber",
]


def _phap_tuyen(ds: pydicom.Dataset) -> np.ndarray:
    h = np.array([float(x) for x in ds.ImageOrientationPatient], dtype=float)
    return np.cross(h[:3], h[3:])


def _sap_lat(ds_list: list[pydicom.Dataset]) -> list[pydicom.Dataset]:
    """Sắp các lát theo vị trí thật trong không gian.

    Không sắp theo InstanceNumber: chuỗi của máy Siemens có thể đánh số ngược
    hoặc ngắt quãng. Chiếu vị trí lên pháp tuyến của lát cắt mới là thứ tự thật.
    """
    n = _phap_tuyen(ds_list[0])
    return sorted(ds_list, key=lambda d: float(
        np.dot(np.array([float(x) for x in d.ImagePositionPatient]), n)))


def khu_dinh_danh(ds: pydicom.Dataset) -> pydicom.Dataset:
    ds.remove_private_tags()          # thẻ riêng của Siemens (CSA) có thể chứa PHI

    ds.PatientName = TEN_MOI
    ds.PatientID = MA_MOI
    ds.StudyDescription = MO_TA_CA
    ds.SpecificCharacterSet = CHARSET

    for ten in CAN_XOA:
        if ten in ds:
            ds.data_element(ten).value = ""

    # Quét nốt các thẻ ở tầng ngoài cùng (không đi vào sequence): kiểu tên người thì xóa.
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
    """Đưa mask về lưới của chuỗi gốc rồi ghi DICOM SEG."""
    src = _sap_lat([pydicom.dcmread(str(f)) for f in files])

    rows, cols = int(src[0].Rows), int(src[0].Columns)
    if rows * cols % 8:
        raise SystemExit(
            f"{rows}x{cols} = {rows * cols} diem anh moi lat, khong chia het cho "
            "8. File SEG nhi phan ghi moi diem anh mot bit va cac lat noi lien "
            "nhau khong dem, nen thu vien doc DICOM cua trinh duyet se doc lech "
            "bit tu lat thu hai. Phai dem them cot nhu ham dem_cho_chan_8.")

    # Đọc lại chính các file đã sắp, để thứ tự lát của khối ảnh trùng đúng thứ
    # tự mình sẽ truyền cho highdicom.
    doc = sitk.ImageSeriesReader()
    doc.SetFileNames([str(f) for f in
                      [Path(d.filename) for d in src]])
    nen = doc.Execute()

    mask = sitk.ReadImage(str(mask_path))
    dem_goc = {n: int((sitk.GetArrayFromImage(mask) == n).sum())
               for n, *_ in REGIONS}

    # Cùng một hệ tọa độ vật lý -> phép biến đổi đồng nhất. Láng giềng gần nhất
    # để không sinh ra giá trị nhãn trung gian (ví dụ 1,5 giữa nhãn 1 và 2).
    lai = sitk.Resample(mask, nen, sitk.Transform(), sitk.sitkNearestNeighbor,
                        0, sitk.sitkUInt8)
    frames = sitk.GetArrayFromImage(lai).astype(np.uint8)

    if frames.shape != (len(src), rows, cols):
        raise SystemExit(f"kich thuoc lech: {frames.shape} vs "
                         f"{(len(src), rows, cols)}")

    co = [n for n, *_ in REGIONS if int((frames == n).sum()) > 0]
    if not co:
        raise SystemExit("mask rong sau khi doi luoi")

    # DICOM SEG bắt buộc số hiệu vùng liên tục 1..N.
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
