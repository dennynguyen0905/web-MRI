"""Sinh file JSON mô tả ca chụp để OHIF mở THẲNG, không phải kéo thả file nữa.

Vì sao: nguồn 'dicomlocal' của OHIF giữ ảnh trong bộ nhớ trình duyệt — tải lại
trang là mất, mỗi lần demo lại phải kéo 621 file vào. Nguồn 'dicomjson' thì khác:
nó đọc một file JSON liệt kê sẵn các chuỗi ảnh, mỗi ảnh trỏ tới một địa chỉ HTTP.
Mở địa chỉ là có ca ngay.

    python ohif/make_dicomjson.py            # mọi ca trong ohif/dicom_out
    python ohif/make_dicomjson.py --goc http://localhost:8080

Chạy xong thì bật máy chủ tĩnh:

    python ohif/serve_dicom.py
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import pydicom
from pydicom.dataset import Dataset
from pydicom.multival import MultiValue
from pydicom.sequence import Sequence
from pydicom.valuerep import DSfloat, IS, PersonName

ROOT = Path(__file__).resolve().parents[1]
DICOM_OUT = ROOT / "ohif" / "dicom_out"
GOC_MAC_DINH = "http://localhost:8080"

# PixelData không bao giờ được đưa vào JSON: nó là toàn bộ ảnh, nhét vào thì file
# JSON phình lên hàng trăm MB và trình duyệt treo.
BO_QUA = {"PixelData", "FloatPixelData", "DoubleFloatPixelData"}


def _tri(v):
    """Đổi giá trị pydicom sang kiểu JSON hiểu được."""
    if isinstance(v, Dataset):
        return _ds_sang_dict(v)
    # Sequence phải xét riêng: nó không phải list hay MultiValue, và file SEG thì
    # lồng rất nhiều tầng sequence (mô tả từng vùng, từng khung ảnh).
    if isinstance(v, (Sequence, MultiValue, list)):
        return [_tri(x) for x in v]
    if isinstance(v, PersonName):
        return str(v)
    if isinstance(v, DSfloat):
        return float(v)
    if isinstance(v, IS):
        return int(v)
    if isinstance(v, bytes):
        return None                      # dữ liệu nhị phân: bỏ, OHIF không cần
    return v


def _ds_sang_dict(ds: Dataset) -> dict:
    out = {}
    for el in ds:
        if not el.keyword or el.keyword in BO_QUA:
            continue
        gt = _tri(el.value)
        if gt is not None:
            out[el.keyword] = gt
    return out


def _doc_chuoi(series_dir: Path, goc: str, case: str) -> dict | None:
    files = sorted(series_dir.glob("*.dcm"))
    if not files:
        return None

    instances = []
    dau = None
    for f in files:
        ds = pydicom.dcmread(f)
        if dau is None:
            dau = ds
        md = _ds_sang_dict(ds)
        # OHIF cần biết ảnh nén kiểu gì để giải mã cho đúng
        md["TransferSyntaxUID"] = str(ds.file_meta.TransferSyntaxUID)
        duong = f"{goc}/{case}/{series_dir.name}/{f.name}"
        instances.append({
            "metadata": md,
            # tiền tố 'dicomweb:' báo cho OHIF biết đây là một file DICOM trọn vẹn
            "url": f"dicomweb:{duong}",
        })

    instances.sort(key=lambda i: int(i["metadata"].get("InstanceNumber", 0)))
    return {
        "SeriesInstanceUID": str(dau.SeriesInstanceUID),
        "SeriesNumber": int(getattr(dau, "SeriesNumber", 0) or 0),
        "SeriesDescription": str(getattr(dau, "SeriesDescription", "")),
        "Modality": str(dau.Modality),
        "instances": instances,
    }


def dung_ca(case_dir: Path, goc: str) -> dict:
    chuoi = []
    for d in sorted(case_dir.iterdir()):
        if not d.is_dir():
            continue
        s = _doc_chuoi(d, goc, case_dir.name)
        if s:
            chuoi.append(s)
            print(f"    {s['SeriesDescription'] or s['Modality']:28s} "
                  f"{len(s['instances']):3d} anh")

    if not chuoi:
        raise SystemExit(f"khong doc duoc chuoi nao trong {case_dir}")

    mau = chuoi[0]["instances"][0]["metadata"]
    return {
        "StudyInstanceUID": mau["StudyInstanceUID"],
        "StudyDescription": mau.get("StudyDescription", ""),
        "StudyDate": mau.get("StudyDate", ""),
        "StudyTime": mau.get("StudyTime", ""),
        "PatientName": mau.get("PatientName", ""),
        "PatientID": mau.get("PatientID", ""),
        "AccessionNumber": mau.get("AccessionNumber", ""),
        # Thiếu hai trường này thì bảng bên trái hiện chữ "NaN" thay vì số ảnh.
        "NumInstances": sum(len(s["instances"]) for s in chuoi),
        "Modalities": "\\".join(sorted({s["Modality"] for s in chuoi})),
        "series": chuoi,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--goc", default=GOC_MAC_DINH, help="dia chi may chu phuc vu anh")
    ap.add_argument("--ra", default=str(DICOM_OUT / "cases.json"))
    args = ap.parse_args()

    cases = [d for d in sorted(DICOM_OUT.iterdir()) if d.is_dir()]
    if not cases:
        raise SystemExit(f"khong co ca nao trong {DICOM_OUT} — chay nifti_to_dicom.py truoc")

    goc = args.goc.rstrip("/")
    studies = []
    for cd in cases:
        print(cd.name)
        st = dung_ca(cd, goc)
        studies.append(st)

        # Mỗi ca một file riêng: mở file nào thì bảng bên trái chỉ liệt kê đúng
        # ca đó. Dùng chung một file thì OHIF hiện "Multiple Patients" và xổ cả
        # hai ca vào cùng một danh sách — nhìn rối khi trình bày.
        rieng = DICOM_OUT / f"{cd.name}.json"
        rieng.write_text(json.dumps({"studies": [st]}, ensure_ascii=False), encoding="utf8")
        print(f"    -> {rieng.name}  ({rieng.stat().st_size / 1024 / 1024:.1f} MB)"
              f"  UID {st['StudyInstanceUID'][-12:]}")

    ra = Path(args.ra)
    ra.write_text(json.dumps({"studies": studies}, ensure_ascii=False), encoding="utf8")
    print(f"\nXong {len(studies)} ca. File gop: {ra.relative_to(ROOT)}")
    print("\nBuoc tiep:")
    print("  1. python ohif/serve_dicom.py")
    print("  2. mo mot trong cac dia chi sau:")
    for cd, st in zip(cases, studies):
        print(f"     http://localhost:3000/segmentation/dicomjson"
              f"?url={goc}/{cd.name}.json"
              f"&StudyInstanceUIDs={st['StudyInstanceUID']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
