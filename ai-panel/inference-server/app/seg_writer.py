"""Ghi mask AI thành DICOM SEG gắn vào chuỗi T1c gốc (doc/11 mục 3.1).

Ý tưởng lấy từ `nifti_to_seg.py` của NeuroView (nhãn, màu, mã SNOMED giữ nguyên để bác sĩ thấy cùng
một bảng chú giải), nhưng KHÁC ở đầu vào: ở đây mask đã nằm đúng lưới của chuỗi T1c gốc trên PACS
(frame k <-> tệp k theo thứ tự SimpleITK), nên không cần chuyển vị/xoay như bản Electron.

Giới hạn đã biết (chưa xử lý): nếu Rows*Columns không chia hết cho 8 thì SEG dạng BINARY bị
dcmjs (thư viện đọc DICOM của trình duyệt) đọc lệch bit — NeuroView tránh bằng cách đệm cột khi tự sinh
ảnh, điều không làm được với ảnh máy chụp thật. Hàm trả về `bit_aligned=False` để cho biết.
"""
from __future__ import annotations

from pathlib import Path

import highdicom as hd
import numpy as np
import pydicom
from pydicom.sr.coding import Code
from pydicom.uid import generate_uid

SCT = "SCT"
CATEGORY = Code("49755003", SCT, "Morphologically Abnormal Structure")
# (nhãn BraTS, tên hiển thị, mã SNOMED, màu) — PHẢI khớp chú giải màu của NeuroView.
REGIONS = [
    (1, "Hoại tử / không bắt thuốc", Code("6574001", SCT, "Necrosis"), "#3c82ff"),
    (2, "Phù quanh u", Code("79654002", SCT, "Edema"), "#3cc85a"),
    (3, "Bắt thuốc (ET)", Code("108369006", SCT, "Neoplasm"), "#ff463c"),
]
CHARSET = "ISO_IR 192"   # UTF-8, để giữ dấu tiếng Việt


def _hex_to_cielab(hex_color: str) -> hd.color.CIELabColor:
    """sRGB -> CIELab (D65) — chép từ NeuroView/nifti_to_seg.py."""
    h = hex_color.lstrip("#")
    rgb = np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float64) / 255.0
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    m = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    xyz = m @ lin
    t = xyz / np.array([0.95047, 1.0, 1.08883])
    f = np.where(t > 0.008856, np.cbrt(t), 7.787 * t + 16.0 / 116.0)
    return hd.color.CIELabColor(l_star=116.0 * f[1] - 16.0,
                                a_star=500.0 * (f[0] - f[1]),
                                b_star=200.0 * (f[1] - f[2]))


def write_seg(mask_zyx: np.ndarray, source_files: list[Path], out_path: Path, *,
              description: str, series_number: int = 98,
              model_name: str = "SegResNetDS", model_version: str = "1.0") -> dict:
    """`mask_zyx`: uint8 (số lát, rows, cols), nhãn 0..3, đã nằm đúng thứ tự `source_files`."""
    src = [pydicom.dcmread(str(f)) for f in source_files]
    if mask_zyx.shape[0] != len(src):
        raise ValueError(f"so lat lech: mask {mask_zyx.shape[0]} vs anh {len(src)}")
    rows, cols = int(src[0].Rows), int(src[0].Columns)
    if mask_zyx.shape[1:] != (rows, cols):
        raise ValueError(f"kich thuoc lat lech: mask {mask_zyx.shape[1:]} vs anh {(rows, cols)}")

    present = [n for n, *_ in REGIONS if int((mask_zyx == n).sum()) > 0]
    if not present:
        raise ValueError("mask rong, khong co nhan nao")
    renum = {old: i + 1 for i, old in enumerate(present)}      # SEG bắt buộc số đoạn liên tục
    relabelled = np.zeros_like(mask_zyx)
    for old, new in renum.items():
        relabelled[mask_zyx == old] = new

    descriptions = [
        hd.seg.SegmentDescription(
            segment_number=renum[num], segment_label=label,
            segmented_property_category=CATEGORY, segmented_property_type=code,
            algorithm_type=hd.seg.SegmentAlgorithmTypeValues.AUTOMATIC,
            algorithm_identification=hd.AlgorithmIdentificationSequence(
                name=model_name, version=model_version,
                family=Code("113456", "DCM", "Artificial Intelligence")),
            display_color=_hex_to_cielab(color))
        for num, label, code, color in REGIONS if num in renum
    ]

    series_uid, sop_uid = generate_uid(), generate_uid()
    seg = hd.seg.Segmentation(
        source_images=src, pixel_array=relabelled,
        segmentation_type=hd.seg.SegmentationTypeValues.BINARY,
        segment_descriptions=descriptions,
        series_instance_uid=series_uid, series_number=series_number,
        sop_instance_uid=sop_uid, instance_number=1,
        manufacturer="NeuroView", manufacturer_model_name="SegResNetDS (MONAI Auto3DSeg)",
        software_versions=model_version, device_serial_number="0001",
        series_description=description,
        content_description="Ba vùng u não do model sinh ra",
        content_creator_name="NeuroView",
        omit_empty_frames=True,
    )
    seg.SpecificCharacterSet = CHARSET
    for item in seg.SegmentSequence:     # dcmjs không kế thừa bảng mã từ gốc xuống item
        item.SpecificCharacterSet = CHARSET

    out_path.parent.mkdir(parents=True, exist_ok=True)
    seg.save_as(str(out_path))
    return {"file": out_path, "series_instance_uid": series_uid, "sop_instance_uid": sop_uid,
            "bit_aligned": (rows * cols) % 8 == 0}
