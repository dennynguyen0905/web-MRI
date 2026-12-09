"""Nap du lieu MRI vao ho so benh nhan RIS tren may chu NeuroView (chua chay AI).

Ho tro ba dang thu muc nguon:
  1. 4 file NIfTI chuan BraTS (*-t1n/-t1c/-t2w/-t2f.nii[.gz]) -> doi sang DICOM
  2. 4 thu muc chuoi DICOM da chuan hoa (01_t1n..04_t2f) -> gan lai header BN RIS
  3. Thu muc DICOM tho cua may chup -> tien xu ly 5 buoc ve luoi 1mm -> doi sang DICOM

Ket qua:
  - Thu muc <du_lieu>/<ten_ca>/01_t1n .. 04_t2f voi StudyInstanceUID moi hop le DICOM
  - File mo ta <du_lieu>/<ten_ca>.json dung dinh dang dicomjson cho OHIF v3.14
  - In ra stdout moi dong mot JSON tien do, dong cuoi co {"xong": true, ...}
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import datetime as dt
import json
import re
import shutil
import sys
import tempfile
import time
import traceback
from pathlib import Path

for _luong in (sys.stdout, sys.stderr):
    try:
        _luong.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass

import pydicom
from pydicom.uid import generate_uid

TEN_CA_HOP_LE = re.compile(r"^[A-Za-z0-9_-]+$")
CHUOI = ["t1n", "t1c", "t2w", "t2f"]
CHARSET = "ISO_IR 192"


def _bao(buoc: str, ty_le: float, loi_nhan: str) -> None:
    print(
        json.dumps({"buoc": buoc, "ty_le": ty_le, "loi_nhan": loi_nhan}, ensure_ascii=False),
        flush=True,
    )


def _them_duong_dan_ma_nguon() -> None:
    if getattr(sys, "frozen", False):
        return
    goc = Path(__file__).resolve().parents[2]
    for thu_muc in ("inference", "ohif"):
        p = str(goc / thu_muc)
        if p not in sys.path:
            sys.path.insert(0, p)
    ai_build = str(Path(__file__).resolve().parent)
    if ai_build not in sys.path:
        sys.path.insert(0, ai_build)


def _tim_chuoi_dicom_chuan(thu_muc: Path) -> dict[str, Path]:
    thay: dict[str, Path] = {}
    for d in sorted(p for p in thu_muc.iterdir() if p.is_dir()):
        for mod in CHUOI:
            if d.name.lower().endswith(mod) and mod not in thay:
                if any(d.glob("*.dcm")):
                    thay[mod] = d
    return thay


def _chuyen_nifti_sang_ca(
    nii_map: dict[str, Path],
    ca_dich: Path,
    study_uid: str,
    ma_bn: str,
    ten_bn: str,
    accession: str,
    mo_ta: str,
) -> None:
    from nifti_to_dicom import SERIES_DESC, convert_series

    luc = dt.datetime.now()
    for idx, (mod, (mo_ta_chuoi, so)) in enumerate(SERIES_DESC.items()):
        src_nii = nii_map.get(mod)
        if src_nii is None or not src_nii.is_file():
            raise SystemExit(f"Thiếu chuỗi {mod.upper()} để chuyển sang DICOM")
        _bao("chuyen_dicom", 0.15 + 0.15 * idx, f"Đang dựng chuỗi DICOM {mo_ta_chuoi}…")
        convert_series(
            src_nii,
            ca_dich / f"{so:02d}_{mod}",
            study_uid,
            ma_bn,
            ten_bn,
            mo_ta_chuoi,
            so,
            luc,
            study_desc=mo_ta or "Chụp MRI sọ não",
            accession=accession,
        )


def _sao_chep_dicom_chuan(
    dcm_map: dict[str, Path],
    ca_dich: Path,
    study_uid: str,
    ma_bn: str,
    ten_bn: str,
    accession: str,
    mo_ta: str,
) -> None:
    from nifti_to_dicom import SERIES_DESC

    luc = dt.datetime.now()
    ngay = luc.strftime("%Y%m%d")
    gio = luc.strftime("%H%M%S")

    for idx, (mod, (mo_ta_chuoi, so)) in enumerate(SERIES_DESC.items()):
        src_dir = dcm_map[mod]
        out_dir = ca_dich / f"{so:02d}_{mod}"
        out_dir.mkdir(parents=True, exist_ok=True)
        files = sorted(src_dir.glob("*.dcm"))
        if not files:
            raise SystemExit(f"Không có tệp DICOM trong {src_dir}")
        _bao("chuyen_dicom", 0.15 + 0.15 * idx, f"Đang gắn hồ sơ bệnh nhân vào chuỗi {mo_ta_chuoi}…")
        series_uid = generate_uid()

        def _xu_ly_lat(f: Path) -> None:
            ds = pydicom.dcmread(str(f))
            sop_uid = generate_uid()
            ds.SpecificCharacterSet = CHARSET
            ds.StudyInstanceUID = study_uid
            ds.SeriesInstanceUID = series_uid
            ds.SOPInstanceUID = sop_uid
            ds.FrameOfReferenceUID = study_uid
            if getattr(ds, "file_meta", None) is not None:
                ds.file_meta.MediaStorageSOPInstanceUID = sop_uid
            ds.PatientID = ma_bn
            ds.PatientName = ten_bn
            ds.AccessionNumber = accession
            if mo_ta:
                ds.StudyDescription = mo_ta
            ds.SeriesDescription = mo_ta_chuoi
            ds.SeriesNumber = so
            ds.StudyDate = ngay
            ds.StudyTime = gio
            pydicom.dcmwrite(out_dir / f.name, ds, enforce_file_format=True)

        tong = len(files)
        with ThreadPoolExecutor(max_workers=8) as pool:
            for dem, _ in enumerate(pool.map(_xu_ly_lat, files), start=1):
                if dem % 40 == 0 or dem == tong:
                    ty = 0.15 + 0.15 * (idx + dem / max(1, tong))
                    _bao("chuyen_dicom", round(ty, 3), f"Đang gắn hồ sơ vào chuỗi {mo_ta_chuoi} ({dem}/{tong})…")


def nap_ca(
    tho: Path,
    du_lieu: Path,
    ten_ca: str,
    ma_bn: str,
    ten_bn: str,
    accession: str = "",
    mo_ta: str = "Chụp MRI sọ não",
    chon_tay: dict[str, str] | None = None,
) -> dict:
    _them_duong_dan_ma_nguon()

    if not tho.is_dir():
        raise SystemExit(f"Không tìm thấy thư mục nguồn: {tho}")
    if not TEN_CA_HOP_LE.match(ten_ca):
        raise SystemExit(f"Tên ca không hợp lệ: {ten_ca}")

    t0 = time.time()
    _bao("bat_dau", 0.05, "Đang kiểm tra thư mục dữ liệu MRI…")

    from make_dicomjson import dung_ca
    from tien_xu_ly import _tim_nifti_co_san

    study_uid = generate_uid()
    du_lieu.mkdir(parents=True, exist_ok=True)
    tam = Path(tempfile.mkdtemp(prefix="neuroview_nap_"))
    try:
        tam_ca = tam / ten_ca
        tam_ca.mkdir(parents=True, exist_ok=True)

        nii_san = _tim_nifti_co_san(tho)
        dcm_chuan = _tim_chuoi_dicom_chuan(tho) if len(nii_san) < len(CHUOI) else {}

        if len(nii_san) == len(CHUOI) and not chon_tay:
            _bao("khao_sat", 0.12, "Phát hiện 4 chuỗi NIfTI chuẩn BraTS…")
            _chuyen_nifti_sang_ca(nii_san, tam_ca, study_uid, ma_bn, ten_bn, accession, mo_ta)
        elif len(dcm_chuan) == len(CHUOI) and not chon_tay:
            _bao("khao_sat", 0.12, "Phát hiện 4 chuỗi DICOM chuẩn…")
            _sao_chep_dicom_chuan(dcm_chuan, tam_ca, study_uid, ma_bn, ten_bn, accession, mo_ta)
        else:
            _bao("tien_xu_ly", 0.12, "Đang tiền xử lý ảnh DICOM thô từ máy chụp…")
            thiet_bi = "cpu"
            try:
                import torch
                if torch.cuda.is_available():
                    thiet_bi = "cuda"
            except Exception:
                pass
            from tien_xu_ly import chay as tien_xu_ly_chay

            thu_muc_nii = tien_xu_ly_chay(
                tho, tam / "nii", ten_ca, thiet_bi, chon_tay or {}, _bao
            )
            nii_sau = _tim_nifti_co_san(thu_muc_nii)
            if len(nii_sau) < len(CHUOI):
                raise SystemExit("Thiếu chuỗi xung sau khi tiền xử lý ảnh DICOM thô")
            _chuyen_nifti_sang_ca(nii_sau, tam_ca, study_uid, ma_bn, ten_bn, accession, mo_ta)

        _bao("tao_json", 0.80, "Đang lập chỉ mục DICOMJSON cho trình xem ảnh…")
        mo_ta_ca = dung_ca(tam_ca, "__ORIGIN__/du_lieu")

        _bao("luu_ho_so", 0.90, "Đang lưu bộ ảnh vào kho hồ sơ bệnh nhân…")
        dich_ca = du_lieu / ten_ca
        if dich_ca.exists():
            shutil.rmtree(dich_ca)
        shutil.copytree(tam_ca, dich_ca)
        (du_lieu / f"{ten_ca}.json").write_text(
            json.dumps({"studies": [mo_ta_ca]}, ensure_ascii=False), encoding="utf8"
        )

        ket_qua = {
            "xong": True,
            "ten_ca": ten_ca,
            "study_instance_uid": mo_ta_ca["StudyInstanceUID"],
            "patient_id": ma_bn,
            "patient_name": ten_bn,
            "accession_number": accession,
            "so_chuoi": len(mo_ta_ca["series"]),
            "so_anh": mo_ta_ca["NumInstances"],
            "giay": round(time.time() - t0, 1),
        }
        print(json.dumps(ket_qua, ensure_ascii=False), flush=True)
        return ket_qua
    finally:
        shutil.rmtree(tam, ignore_errors=True)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--tho", required=True, type=Path)
    ap.add_argument("--du-lieu", required=True, type=Path)
    ap.add_argument("--ten-ca", required=True)
    ap.add_argument("--ma-bn", required=True)
    ap.add_argument("--ten-bn", required=True)
    ap.add_argument("--accession", default="")
    ap.add_argument("--mo-ta", default="Chụp MRI sọ não")
    ap.add_argument("--chon", action="append", default=[])
    args = ap.parse_args()

    chon_tay: dict[str, str] = {}
    for c in args.chon:
        mod, _, duong_dan = c.partition("=")
        if mod in CHUOI and duong_dan:
            chon_tay[mod] = duong_dan

    nap_ca(
        tho=args.tho,
        du_lieu=args.du_lieu,
        ten_ca=args.ten_ca,
        ma_bn=args.ma_bn,
        ten_bn=args.ten_bn,
        accession=args.accession,
        mo_ta=args.mo_ta,
        chon_tay=chon_tay,
    )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except SystemExit as e:
        if e.code not in (0, None):
            print(json.dumps({"loi": str(e.code)}, ensure_ascii=False), flush=True)
        raise
    except Exception as e:
        print(
            json.dumps(
                {"loi": f"{type(e).__name__}: {e}", "chi_tiet": traceback.format_exc()[-2000:]},
                ensure_ascii=False,
            ),
            flush=True,
        )
        raise SystemExit(1)
