"""Chuyen ca BraTS tu NIfTI sang DICOM de day vao Orthanc cho OHIF doc.

Vi sao can: OHIF la phan mem DICOM, doc du lieu qua chuan DICOMweb. Ca demo BraTS
cua minh dang la .nii.gz nen phai doi truoc, neu khong OHIF khong nhin thay gi.

Moi chuoi (t1c/t1n/t2f/t2w) thanh MOT series rieng, cung mot StudyInstanceUID —
dung nhu mot lan chup that co 4 chuoi. Mask KHONG chuyen o day: mask phai la
DICOM SEG, lam rieng o `nifti_to_seg.py`.

    python ohif/nifti_to_dicom.py                       # 2 ca demo trong viewer/data
    python ohif/nifti_to_dicom.py --case <thu_muc> --out <thu_muc_ra>
"""
from __future__ import annotations

import argparse
import datetime as dt
from pathlib import Path

import nibabel as nib
import numpy as np
import pydicom
from pydicom.dataset import Dataset, FileMetaDataset
from pydicom.uid import ExplicitVRLittleEndian, generate_uid

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "viewer" / "data"
OUT = ROOT / "ohif" / "dicom_out"
DEMO = ["BraTS-GLI-01006-000", "BraTS-GLI-01748-000"]

# Ten chuoi cho de doc trong OHIF. BraTS dat ten theo kieu rieng cua ho.
# Giu nguyen T1 / T2 / FLAIR vi day la thuat ngu chuan bac si dung hang ngay,
# dich ra tieng Viet nguoc lai kho doc hon.
SERIES_DESC = {
    "t1n": ("T1", 1),
    "t1c": ("T1 sau tiêm thuốc", 2),
    "t2w": ("T2", 3),
    "t2f": ("T2 FLAIR", 4),
}

# Chu co dau chi hien dung khi khai bao bang ma UTF-8.
CHARSET = "ISO_IR 192"


def dem_cho_chan_8(vol: np.ndarray) -> np.ndarray:
    """Dem them cot cho so diem anh moi lat chia het cho 8.

    Vi sao: file mask (DICOM SEG) ghi moi diem anh bang MOT bit, cac lat noi
    lien nhau khong dem. Neu Rows*Columns khong chia het cho 8 thi lat thu hai
    tro di bat dau giua chung mot byte; thu vien doc DICOM cua trinh duyet doc
    lech bit, tuong cac vung chong len nhau, roi tach mask thanh nhieu khoi va
    tinh sai khoang cach lat cat -> the tich bao ra sai gan ba lan.

    Ca BraTS 240x240 = 57600 bit, chia het cho 8 nen khong bao gio lo ra. Ca cua
    benh vien 230x173 = 39790 bit thi dinh ngay.

    Dem vao PHIA CUOI truc X: goc toa do nam o diem anh dau tien nen dem o cuoi
    khong lam xe dich hinh anh.
    """
    x, y = vol.shape[0], vol.shape[1]
    them = 0
    while (x + them) * y % 8 != 0:
        them += 1
        if them > 8:                       # y le thi khong bao gio chia het
            raise SystemExit(f"khong dem duoc cho {x}x{y} chia het cho 8")
    if them == 0:
        return vol
    dem = [(0, them), (0, 0)] + [(0, 0)] * (vol.ndim - 2)
    return np.pad(vol, dem, mode="constant", constant_values=0)


def huong_va_goc(affine: np.ndarray) -> tuple[list[float], np.ndarray, np.ndarray]:
    """Doi ma tran affine cua NIfTI thanh huong + goc toa do cua DICOM.

    Vi sao phai tinh: truoc day hai the nay ghi cung [1,0,0,0,1,0] va [0,0,k*dz].
    Anh BraTS phat hanh theo quy uoc LPS nen tinh co trung, demo van dung. Nhung
    dcm2niix xuat anh benh vien theo quy uoc RAS — nguoc lai ca hai truc ngang —
    nen ca benh vien bi QUAY 180 DO: nhan truoc/sau va trai/phai deu chi nham ben.
    Sai the nay khong lam lech mat na chong len anh, cung khong lam sai the tich,
    nhung bac si doc ra u ben trai trong khi that ra la ben phai.

    NIfTI dung he RAS, DICOM dung he LPS -> doi dau hai truc dau.
    Anh ghi ra cat theo `vol[:, :, k].T` nen chi so COT chay theo truc 0 cua
    mang, chi so HANG chay theo truc 1.
    """
    lps = np.diag([-1.0, -1.0, 1.0, 1.0]) @ np.asarray(affine, dtype=float)

    cot = lps[:3, 0]
    hang = lps[:3, 1]
    lat = lps[:3, 2]

    def don_vi(v: np.ndarray) -> np.ndarray:
        n = float(np.linalg.norm(v))
        return v / n if n > 1e-9 else v

    cot = don_vi(cot)
    hang = don_vi(hang)
    # Anh chup cheo mot chut thi hai truc khong vuong goc tuyet doi; keo lai cho
    # vuong, sai lech co vai phan van do nhung thu vien doc DICOM kho tinh hon.
    hang = don_vi(hang - float(np.dot(hang, cot)) * cot)

    iop = [float(v) for v in np.concatenate([cot, hang])]
    return iop, lps[:3, 3], lat


def _base_ds(study_uid: str, series_uid: str, pid: str, pname: str,
             desc: str, series_no: int, when: dt.datetime,
             study_desc: str = "BraTS 2023 (bộ dữ liệu nghiên cứu công khai)",
             accession: str = "") -> Dataset:
    ds = Dataset()
    ds.file_meta = FileMetaDataset()
    ds.file_meta.MediaStorageSOPClassUID = "1.2.840.10008.5.1.4.1.1.4"   # MR Image Storage
    ds.file_meta.TransferSyntaxUID = ExplicitVRLittleEndian
    ds.file_meta.ImplementationClassUID = generate_uid()

    ds.SOPClassUID = "1.2.840.10008.5.1.4.1.1.4"
    ds.StudyInstanceUID = study_uid
    ds.SeriesInstanceUID = series_uid
    # Day la du lieu CONG KHAI cua BraTS, khong phai benh nhan that -> ten dat theo ma ca
    ds.PatientID = pid
    ds.PatientName = pname
    ds.PatientBirthDate = ""
    ds.PatientSex = ""
    ds.StudyID = "1"
    ds.AccessionNumber = accession
    ds.SpecificCharacterSet = CHARSET
    ds.Modality = "MR"
    ds.SeriesDescription = desc
    ds.StudyDescription = study_desc
    ds.SeriesNumber = series_no
    ds.StudyDate = when.strftime("%Y%m%d")
    ds.StudyTime = when.strftime("%H%M%S")
    ds.SeriesDate, ds.SeriesTime = ds.StudyDate, ds.StudyTime
    ds.Manufacturer = "NeuroView (converted from NIfTI)"

    ds.SamplesPerPixel = 1
    ds.PhotometricInterpretation = "MONOCHROME2"
    ds.BitsAllocated = 16
    ds.BitsStored = 16
    ds.HighBit = 15
    ds.PixelRepresentation = 0                       # unsigned
    ds.RescaleIntercept = "0"
    ds.RescaleSlope = "1"
    return ds


def convert_series(nii_path: Path, out_dir: Path, study_uid: str, pid: str,
                   pname: str, desc: str, series_no: int, when: dt.datetime,
                   study_desc: str = "BraTS 2023 (bộ dữ liệu nghiên cứu công khai)",
                   accession: str = "") -> int:
    img = nib.load(str(nii_path))
    vol = np.asanyarray(img.dataobj).astype(np.float32)
    vol = dem_cho_chan_8(vol)
    zooms = [float(z) for z in img.header.get_zooms()[:3]]
    # Dem them cot o PHIA CUOI truc 0 nen diem anh dau tien khong xe dich, goc
    # toa do lay thang tu affine van dung.
    iop, goc, buoc_lat = huong_va_goc(img.affine)
    phap_tuyen = np.cross(iop[:3], iop[3:])

    # Dua ve 16 bit khong dau, giu nguyen tuong quan cuong do trong ca chuoi
    vmax = float(vol.max())
    scale = 4095.0 / vmax if vmax > 0 else 1.0
    vol16 = np.clip(np.rint(vol * scale), 0, 65535).astype(np.uint16)

    # Cua so xam phai tinh MOT LAN cho ca chuoi, khong tinh theo tung lat.
    # Bay da dinh: lat dau tien nam ngoai dau nen gia tri lon nhat gan 0, dat
    # WindowWidth theo lat do thi moi thu deu bao hoa -> mo ca ra thay TRANG XOA.
    nz = vol16[vol16 > 0]
    if nz.size:
        lo, hi = (float(v) for v in np.percentile(nz, [1, 99]))
    else:
        lo, hi = 0.0, 1.0
    ww = max(hi - lo, 1.0)
    wc = lo + ww / 2.0

    series_uid = generate_uid()
    out_dir.mkdir(parents=True, exist_ok=True)
    n_slices = vol16.shape[2]                        # nibabel: (X, Y, Z) -> cat theo Z

    for k in range(n_slices):
        ds = _base_ds(study_uid, series_uid, pid, pname, desc, series_no, when,
                      study_desc, accession=accession)
        ds.SOPInstanceUID = generate_uid()
        ds.file_meta.MediaStorageSOPInstanceUID = ds.SOPInstanceUID
        ds.InstanceNumber = k + 1

        sl = np.ascontiguousarray(vol16[:, :, k].T)  # (rows=Y, cols=X)
        ds.Rows, ds.Columns = sl.shape
        ds.PixelSpacing = [f"{zooms[1]:.6f}", f"{zooms[0]:.6f}"]   # [row, col]
        ds.SliceThickness = f"{zooms[2]:.6f}"
        ds.SpacingBetweenSlices = f"{zooms[2]:.6f}"
        # Huong va vi tri lay tu affine cua chinh file NIfTI, KHONG ghi cung.
        # ImagePositionPatient tang deu theo phap tuyen lat cat, OHIF can dieu do
        # de dung duoc khoi 3D va cac khung nhin MPR.
        vi_tri = goc + k * buoc_lat
        ds.ImageOrientationPatient = [f"{v:.9f}" for v in iop]
        ds.ImagePositionPatient = [f"{v:.6f}" for v in vi_tri]
        ds.SliceLocation = f"{float(np.dot(vi_tri, phap_tuyen)):.6f}"
        ds.FrameOfReferenceUID = study_uid           # 4 chuoi chung mot he toa do
        ds.WindowCenter = f"{wc:.1f}"
        ds.WindowWidth = f"{ww:.1f}"
        ds.PixelData = sl.tobytes()

        pydicom.dcmwrite(out_dir / f"{k + 1:04d}.dcm", ds,
                         enforce_file_format=True)
    return n_slices


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--case", default="", help="thu muc mot ca; bo trong = 2 ca demo")
    ap.add_argument("--out", default=str(OUT))
    # Ba tham so duoi day de dung cho ca cua benh vien: KHONG bao gio lay ten
    # that cua benh nhan lam ten o day. File NIfTI da qua tien xu ly nen khong
    # con the DICOM goc, ten hien ra trong phan mem la ten minh dat o day.
    ap.add_argument("--ten-bn", default="", help="ten hien trong phan mem")
    ap.add_argument("--ma-bn", default="", help="ma benh nhan hien trong phan mem")
    ap.add_argument("--mo-ta", default="", help="mo ta ca chup")
    ap.add_argument("--ten-ra", default="", help="ten thu muc ket qua")
    ap.add_argument("--ngay", default="", help="ngay chup dang YYYYMMDD")
    args = ap.parse_args()

    cases = [Path(args.case)] if args.case else [DATA / c for c in DEMO]
    out_root = Path(args.out)
    if args.ngay:
        when = dt.datetime.strptime(args.ngay, "%Y%m%d").replace(hour=9)
    else:
        when = dt.datetime(2023, 5, 16, 9, 0, 0)     # ngay cua bo BraTS, khong phai hom nay
    study_desc = args.mo_ta or "BraTS 2023 (bộ dữ liệu nghiên cứu công khai)"

    total = 0
    for cd in cases:
        if not cd.is_dir():
            print(f"  bo qua {cd}: khong co thu muc")
            continue
        study_uid = generate_uid()
        ten_ra = args.ten_ra or cd.name
        pname = args.ten_bn or cd.name
        pid = args.ma_bn or cd.name
        print(f"{cd.name}")
        for mod, (desc, no) in SERIES_DESC.items():
            hits = sorted(cd.glob(f"*-{mod}.nii*"))
            if not hits:
                print(f"  thieu chuoi {mod}")
                continue
            d = out_root / ten_ra / f"{no:02d}_{mod}"
            n = convert_series(hits[0], d, study_uid, pid, pname, desc, no, when,
                               study_desc)
            total += n
            # Duong dan ra co the nam ngoai thu muc goc (khi truyen --out), nen
            # khong ep relative_to nua.
            try:
                hien = d.relative_to(ROOT)
            except ValueError:
                hien = d
            print(f"  {desc:20s} {n:3d} lat -> {hien}")

    print(f"\nXong {total} file DICOM trong {out_root}")
    print("Buoc tiep: day vao Orthanc, vi du")
    print("  curl -u orthanc:orthanc -X POST http://localhost:8042/instances "
          "--data-binary @<file>.dcm")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
