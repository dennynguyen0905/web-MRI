"""Chuyển ca BraTS từ NIfTI sang DICOM để đẩy vào Orthanc cho OHIF đọc.

Vì sao cần: OHIF là phần mềm DICOM, đọc dữ liệu qua chuẩn DICOMweb. Ca demo BraTS
của mình đang là .nii.gz nên phải đổi trước, nếu không OHIF không nhìn thấy gì.

Mỗi chuỗi (t1c/t1n/t2f/t2w) thành MỘT series riêng, cùng một StudyInstanceUID —
đúng như một lần chụp thật có 4 chuỗi. Mask KHÔNG chuyển ở đây: mask phải là
DICOM SEG, làm riêng ở `nifti_to_seg.py`.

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

# Tên chuỗi cho dễ đọc trong OHIF. BraTS đặt tên theo kiểu riêng của họ.
# Giữ nguyên T1 / T2 / FLAIR vì đây là thuật ngữ chuẩn bác sĩ dùng hàng ngày,
# dịch ra tiếng Việt ngược lại khó đọc hơn.
SERIES_DESC = {
    "t1n": ("T1", 1),
    "t1c": ("T1 sau tiêm thuốc", 2),
    "t2w": ("T2", 3),
    "t2f": ("T2 FLAIR", 4),
}

# Chữ có dấu chỉ hiện đúng khi khai báo bảng mã UTF-8.
CHARSET = "ISO_IR 192"


def dem_cho_chan_8(vol: np.ndarray) -> np.ndarray:
    """Đệm thêm cột cho số điểm ảnh mỗi lát chia hết cho 8.

    Vì sao: file mask (DICOM SEG) ghi mỗi điểm ảnh bằng MỘT bit, các lát nối
    liền nhau không đệm. Nếu Rows*Columns không chia hết cho 8 thì lát thứ hai
    trở đi bắt đầu giữa chừng một byte; thư viện đọc DICOM của trình duyệt đọc
    lệch bit, tưởng các vùng chồng lên nhau, rồi tách mask thành nhiều khối và
    tính sai khoảng cách lát cắt -> thể tích báo ra sai gần ba lần.

    Ca BraTS 240x240 = 57600 bit, chia hết cho 8 nên không bao giờ lộ ra. Ca của
    bệnh viện 230x173 = 39790 bit thì dính ngay.

    Đệm vào PHÍA CUỐI trục X: gốc tọa độ nằm ở điểm ảnh đầu tiên nên đệm ở cuối
    không làm xê dịch hình ảnh.
    """
    x, y = vol.shape[0], vol.shape[1]
    them = 0
    while (x + them) * y % 8 != 0:
        them += 1
        if them > 8:                       # chốt chặn vòng lặp; đệm tối đa 7 cột là đủ
            raise SystemExit(f"khong dem duoc cho {x}x{y} chia het cho 8")
    if them == 0:
        return vol
    dem = [(0, them), (0, 0)] + [(0, 0)] * (vol.ndim - 2)
    return np.pad(vol, dem, mode="constant", constant_values=0)


def huong_va_goc(affine: np.ndarray) -> tuple[list[float], np.ndarray, np.ndarray]:
    """Đổi ma trận affine của NIfTI thành hướng + gốc tọa độ của DICOM.

    Vì sao phải tính: trước đây hai thẻ này ghi cứng [1,0,0,0,1,0] và [0,0,k*dz].
    Ảnh BraTS phát hành theo quy ước LPS nên tình cờ trùng, demo vẫn đúng. Nhưng
    dcm2niix xuất ảnh bệnh viện theo quy ước RAS — ngược lại cả hai trục ngang —
    nên ca bệnh viện bị QUAY 180 ĐỘ: nhãn trước/sau và trái/phải đều chỉ nhầm bên.
    Sai thẻ này không làm lệch mặt nạ chồng lên ảnh, cũng không làm sai thể tích,
    nhưng bác sĩ đọc ra u bên trái trong khi thật ra là bên phải.

    NIfTI dùng hệ RAS, DICOM dùng hệ LPS -> đổi dấu hai trục đầu.
    Ảnh ghi ra cắt theo `vol[:, :, k].T` nên chỉ số CỘT chạy theo trục 0 của
    mảng, chỉ số HÀNG chạy theo trục 1.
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
    # Ảnh chụp chéo một chút thì hai trục không vuông góc tuyệt đối; kéo lại cho
    # vuông, sai lệch cỡ vài phần vạn độ nhưng thư viện đọc DICOM khó tính hơn.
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
    # Tên/mã do nơi gọi truyền vào: demo BraTS (dữ liệu công khai) đặt theo mã ca, còn ảnh
    # máy chụp hoặc RIS nạp vào thì có thể là tên, mã của bệnh nhân thật.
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
    # Đệm thêm cột ở PHÍA CUỐI trục 0 nên điểm ảnh đầu tiên không xê dịch, gốc
    # tọa độ lấy thẳng từ affine vẫn đúng.
    iop, goc, buoc_lat = huong_va_goc(img.affine)
    phap_tuyen = np.cross(iop[:3], iop[3:])

    # Đưa về 16 bit không dấu, giữ nguyên tương quan cường độ trong cả chuỗi
    vmax = float(vol.max())
    scale = 4095.0 / vmax if vmax > 0 else 1.0
    vol16 = np.clip(np.rint(vol * scale), 0, 65535).astype(np.uint16)

    # Cửa sổ xám phải tính MỘT LẦN cho cả chuỗi, không tính theo từng lát.
    # Bẫy đã dính: lát đầu tiên nằm ngoài đầu nên giá trị lớn nhất gần 0, đặt
    # WindowWidth theo lát đó thì mọi thứ đều bão hòa -> mở ca ra thấy TRẮNG XÓA.
    nz = vol16[vol16 > 0]
    if nz.size:
        lo, hi = (float(v) for v in np.percentile(nz, [1, 99]))
    else:
        lo, hi = 0.0, 1.0
    ww = max(hi - lo, 1.0)
    wc = lo + ww / 2.0

    series_uid = generate_uid()
    out_dir.mkdir(parents=True, exist_ok=True)
    n_slices = vol16.shape[2]                        # nibabel: (X, Y, Z) -> cắt theo Z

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
        # Hướng và vị trí lấy từ affine của chính file NIfTI, KHÔNG ghi cứng.
        # ImagePositionPatient tăng đều theo pháp tuyến lát cắt, OHIF cần điều đó
        # để dựng được khối 3D và các khung nhìn MPR.
        vi_tri = goc + k * buoc_lat
        ds.ImageOrientationPatient = [f"{v:.9f}" for v in iop]
        ds.ImagePositionPatient = [f"{v:.6f}" for v in vi_tri]
        ds.SliceLocation = f"{float(np.dot(vi_tri, phap_tuyen)):.6f}"
        ds.FrameOfReferenceUID = study_uid           # 4 chuỗi chung một hệ tọa độ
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
    # Các tham số dưới đây để dùng cho ca của bệnh viện: KHÔNG bao giờ lấy tên
    # thật của bệnh nhân làm tên ở đây. File NIfTI đã qua tiền xử lý nên không
    # còn thẻ DICOM gốc, tên hiện ra trong phần mềm là tên mình đặt ở đây.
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
        when = dt.datetime(2023, 5, 16, 9, 0, 0)     # ngày của bộ BraTS, không phải hôm nay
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
            # Đường dẫn ra có thể nằm ngoài thư mục gốc (khi truyền --out), nên
            # không ép relative_to nữa.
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
