"""Chuyen mask AI (.nii.gz) sang DICOM SEG de OHIF doc duoc.

Vi sao can: OHIF khong doc file NIfTI. Nhung no doc DICOM SEG **san co**, khong
phai viet them dong nao o phia giao dien. Va mot khi mask nam trong
SegmentationService cua OHIF thi bang the tich, duong kinh hai chieu, mat 3D va
cat lat khoi u deu tu chay theo.

Mask phai tham chieu dung tung lat anh goc (SOPInstanceUID), neu khong OHIF nap
vao nhung khong biet dat no o dau.

    python ohif/nifti_to_seg.py                      # 2 ca demo
    python ohif/nifti_to_seg.py --case <thu_muc_dicom_da_sinh>
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import highdicom as hd
import nibabel as nib
import numpy as np
import pydicom
from pydicom.sr.coding import Code
from pydicom.uid import generate_uid

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "viewer" / "data"
DICOM_OUT = ROOT / "ohif" / "dicom_out"
DEMO = ["BraTS-GLI-01006-000", "BraTS-GLI-01748-000"]

# Chuoi de dat mask len. Chon T1 sau tiem vi vung bat thuoc nhin ro nhat o day.
REF_SERIES = "02_t1c"

# Ba vung theo quy uoc BraTS. Mau PHAI trung bang chu giai cua ban 2D — bac si
# nhin mau de doan vung, doi mau la doc nham.
SCT = "SCT"
CATEGORY = Code("49755003", SCT, "Morphologically Abnormal Structure")
REGIONS = [
    (1, "Hoại tử / không bắt thuốc", Code("6574001", SCT, "Necrosis"), "#3c82ff"),
    (2, "Phù quanh u", Code("79654002", SCT, "Edema"), "#3cc85a"),
    (3, "Bắt thuốc (ET)", Code("108369006", SCT, "Neoplasm"), "#ff463c"),
]

# DICOM mac dinh dung bang ma khong co tieng Viet -> chu mat dau. ISO_IR 192 la
# UTF-8, phai dat truoc khi ghi thi dau moi con.
CHARSET = "ISO_IR 192"


def _hex_to_cielab(hex_color: str) -> hd.color.CIELabColor:
    """sRGB -> CIELab (D65). DICOM luu mau goi y cua nhan duoi dang CIELab."""
    h = hex_color.lstrip("#")
    rgb = np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float64) / 255.0

    # go gamma sRGB
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    m = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    xyz = m @ lin
    white = np.array([0.95047, 1.00000, 1.08883])      # D65
    t = xyz / white
    f = np.where(t > 0.008856, np.cbrt(t), 7.787 * t + 16.0 / 116.0)

    return hd.color.CIELabColor(
        l_star=116.0 * f[1] - 16.0,
        a_star=500.0 * (f[0] - f[1]),
        b_star=200.0 * (f[1] - f[2]),
    )


def _load_source(series_dir: Path) -> list[pydicom.Dataset]:
    """Doc lai chuoi anh goc, sap theo InstanceNumber.

    Thu tu nay PHAI khop tung khung cua mask ben duoi. Sap theo ten file thi
    cung ra ket qua nhu vay vi file dat ten 0001..0155, nhung doc thang
    InstanceNumber thi chac chan hon.
    """
    files = sorted(series_dir.glob("*.dcm"))
    if not files:
        raise SystemExit(f"khong tim thay .dcm trong {series_dir}")
    ds = [pydicom.dcmread(f) for f in files]
    ds.sort(key=lambda d: int(d.InstanceNumber))
    return ds


def convert(case_dir: Path, dicom_case: Path, out_path: Path,
            mask: Path | None = None,
            mo_ta: str = "Phân đoạn tự động bằng AI",
            so_chuoi: int = 99) -> dict:
    """`mo_ta` va `so_chuoi` de goi y phan biet nhieu ban mask trong cung mot ca.

    Ban cai kem san mot mask tinh truoc; khi nguoi dung bam chay AI thi co them
    mask thu hai. De hai ban cung ten thi o chon hien hai dong y het nhau va
    khong ai biet dong nao vua chay.
    """
    if mask is not None:
        mask_path = mask
        if not mask_path.exists():
            raise SystemExit(f"khong thay mask {mask_path}")
    else:
        hits = sorted(case_dir.glob("*-seg-ai.nii*")) or sorted(case_dir.glob("*-seg.nii*"))
        if not hits:
            raise SystemExit(f"khong co mask trong {case_dir}")
        mask_path = hits[0]

    src = _load_source(dicom_case / REF_SERIES)
    vol = np.asanyarray(nib.load(str(mask_path)).dataobj).astype(np.uint8)
    # Anh goc da duoc dem cho so diem anh moi lat chia het cho 8; mask phai dem
    # y het, neu khong kich thuoc lech nhau va script dung lai o buoc kiem tra.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from nifti_to_dicom import dem_cho_chan_8

    vol = dem_cho_chan_8(vol)

    if vol.shape[2] != len(src):
        raise SystemExit(
            f"so lat lech nhau: mask {vol.shape[2]} vs anh {len(src)} — "
            "co the DICOM sinh tu ca khac")

    # Xoay y het luc sinh anh (`vol[:, :, k].T`), neu khong mask se lech 90 do
    # so voi anh — nhin thi thay ngay nhung de bo qua neu chi liec.
    frames = np.stack([np.ascontiguousarray(vol[:, :, k].T) for k in range(vol.shape[2])])

    rows, cols = int(src[0].Rows), int(src[0].Columns)
    if frames.shape[1:] != (rows, cols):
        raise SystemExit(f"kich thuoc lat lech: mask {frames.shape[1:]} vs anh {(rows, cols)}")

    present = [n for n, *_ in REGIONS if int((frames == n).sum()) > 0]
    if not present:
        raise SystemExit("mask rong, khong co nhan nao")

    # Danh so lai lien tuc 1..N: DICOM SEG bat buoc segment number khong ngat quang.
    renum = {old: i + 1 for i, old in enumerate(present)}
    relabelled = np.zeros_like(frames)
    for old, new in renum.items():
        relabelled[frames == old] = new

    descriptions = []
    for num, label, code, color in REGIONS:
        if num not in renum:
            continue
        descriptions.append(hd.seg.SegmentDescription(
            segment_number=renum[num],
            segment_label=label,
            segmented_property_category=CATEGORY,
            segmented_property_type=code,
            algorithm_type=hd.seg.SegmentAlgorithmTypeValues.AUTOMATIC,
            algorithm_identification=hd.AlgorithmIdentificationSequence(
                name="SegResNetDS", version="1.0",
                family=Code("113456", "DCM", "Artificial Intelligence"),
            ),
            display_color=_hex_to_cielab(color),
        ))

    seg = hd.seg.Segmentation(
        source_images=src,
        pixel_array=relabelled,
        segmentation_type=hd.seg.SegmentationTypeValues.BINARY,
        segment_descriptions=descriptions,
        series_instance_uid=generate_uid(),
        series_number=so_chuoi,
        sop_instance_uid=generate_uid(),
        instance_number=1,
        manufacturer="NeuroView",
        manufacturer_model_name="SegResNetDS (MONAI Auto3DSeg)",
        software_versions="2.5",
        device_serial_number="0001",
        series_description=mo_ta,
        content_description="Ba vùng u não do model sinh ra",
        content_creator_name="NeuroView",
        omit_empty_frames=True,      # bo lat trong cho file nhe di
    )

    seg.SpecificCharacterSet = CHARSET
    # Dat them vao TUNG item cua SegmentSequence: thu vien doc DICOM cua trinh
    # duyet (dcmjs) khong ke thua bang ma tu goc xuong item cua chuoi, khong ghi
    # lai o day thi ten vung hien ra thanh chu rac.
    for item in seg.SegmentSequence:
        item.SpecificCharacterSet = CHARSET

    out_path.parent.mkdir(parents=True, exist_ok=True)
    seg.save_as(out_path)

    voxel_ml = float(np.prod([float(x) for x in src[0].PixelSpacing]
                             + [float(src[0].SliceThickness)])) / 1000.0
    return {
        "file": out_path,
        "kb": out_path.stat().st_size // 1024,
        "vung": {label: round(int((frames == num).sum()) * voxel_ml, 2)
                 for num, label, _, _ in REGIONS if num in renum},
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--case", default="", help="ten ca; bo trong = 2 ca demo")
    # Ca cua benh vien co hai file mask nam canh nhau: ban bac si khoanh tay va
    # ban model sinh ra. Phai chi ro file nao, khong de script tu doan.
    ap.add_argument("--mask", default="", help="duong dan file mask .nii.gz")
    ap.add_argument("--thu-muc-nguon", default="", help="thu muc chua file NIfTI")
    ap.add_argument("--thu-muc-dicom", default="", help="thu muc DICOM da sinh")
    args = ap.parse_args()

    if args.thu_muc_dicom:
        cd = Path(args.thu_muc_nguon or args.thu_muc_dicom)
        dd = Path(args.thu_muc_dicom)
        print(dd.name)
        r = convert(cd, dd, dd / "99_seg" / "seg.dcm",
                    Path(args.mask) if args.mask else None)
        print(f"  -> {r['file'].relative_to(ROOT)}  ({r['kb']} KB)")
        for k, v in r["vung"].items():
            print(f"     {k:28s} {v:8.2f} ml")
        return 0

    names = [args.case] if args.case else DEMO
    for name in names:
        cd, dd = DATA / name, DICOM_OUT / name
        if not (cd.is_dir() and dd.is_dir()):
            print(f"  bo qua {name}: thieu thu muc")
            continue
        print(name)
        r = convert(cd, dd, dd / "99_seg" / "seg.dcm",
                    Path(args.mask) if args.mask else None)
        print(f"  -> {r['file'].relative_to(ROOT)}  ({r['kb']} KB)")
        for k, v in r["vung"].items():
            print(f"     {k:28s} {v:8.2f} ml")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
