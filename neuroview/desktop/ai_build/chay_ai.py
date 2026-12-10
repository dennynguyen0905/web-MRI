"""Chay AI phan doan u nao ngay tren may, cho ban cai NeuroView.

Electron goi chuong trinh nay, no lam tron mot vong:

    DICOM 4 chuoi  ->  NIfTI  ->  mask  ->  DICOM SEG  ->  OHIF hien len

Vi sao phai di vong: model an NIfTI, con OHIF chi doc DICOM SEG. Hai buoc dau
cuoi la doi dinh dang, buoc giua moi la AI.

    python chay_ai.py --ca <thu_muc_ca> --ckpt <model.pt>

In ra stdout moi dong mot ban tin JSON de ben Electron doc tien do:

    {"buoc": "doc_anh", "ty_le": 0.1, "loi_nhan": "Dang doc anh..."}
    {"xong": true, "seg": "...", "giay": 93.4, "the_tich": {...}}

Duong dan cua nguoi dung khong bao gio duoc noi thang vao chuoi lenh; moi thu
di qua tham so nen khong co chuyen chen lenh.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import tempfile
import time
import traceback
from pathlib import Path

# Ban da dong goi ghi stdout bang bang ma cp1252 cua Windows, gap chu "Đ" la
# chet ngay dong dau. Phai ep UTF-8 TRUOC khi in bat cu thu gi. Chay tu ma nguon
# khong lo ra loi nay nen rat de tuong da xong.
for _luong in (sys.stdout, sys.stderr):
    try:
        _luong.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass

import nibabel as nib
import numpy as np
import pydicom

# Ten thu muc chuoi trong ban cai: 01_t1n, 02_t1c, 03_t2w, 04_t2f.
# Khoa la duoi ma `infer_brats.py` doc.
CHUOI = ["t1n", "t1c", "t2w", "t2f"]

# Thu muc chua ket qua AI. De rieng voi 99_seg (mask tinh san kem theo ban cai)
# de nguoi dung phan biet duoc cai nao la may vua chay.
THU_MUC_KET_QUA = "98_seg_ai"

# Ten ca moi sinh ra tu anh tho se thanh ten thu muc va thanh mot phan dia chi
# trang. Chi cho chu, so, gach ngang va gach duoi — khong co dau cham nen khong
# viet duoc '..' de tro nguoc ra ngoai du_lieu.
TEN_CA_HOP_LE = re.compile(r"^[A-Za-z0-9_-]+$")


def _bao(buoc: str, ty_le: float, loi_nhan: str) -> None:
    """Bao tien do cho Electron. Phai xa dem ngay, khong thi no nam trong bo dem
    cho den luc chuong trinh ket thuc va thanh tien do vo dung."""
    print(json.dumps({"buoc": buoc, "ty_le": ty_le, "loi_nhan": loi_nhan},
                     ensure_ascii=False), flush=True)


def _them_duong_dan_ma_nguon() -> None:
    """Khi chay tu ma nguon (chua dong goi) thi tro vao inference/ va ohif/.

    Ban da dong goi khong can, vi PyInstaller da nhet san cac module do vao.
    """
    if getattr(sys, "frozen", False):
        return
    goc = Path(__file__).resolve().parents[2]
    for thu_muc in ("inference", "ohif"):
        p = str(goc / thu_muc)
        if p not in sys.path:
            sys.path.insert(0, p)


def tim_chuoi(ca: Path) -> dict[str, Path]:
    """Tim 4 thu muc chuoi trong mot ca. Khop theo duoi ten, khong theo so thu tu."""
    thay: dict[str, Path] = {}
    for d in sorted(p for p in ca.iterdir() if p.is_dir()):
        for mod in CHUOI:
            if d.name.lower().endswith(mod) and mod not in thay:
                thay[mod] = d
    thieu = [m for m in CHUOI if m not in thay]
    if thieu:
        raise SystemExit(
            f"Ca nay thieu {len(thieu)}/4 chuoi ({', '.join(thieu)}). "
            "Model duoc huan luyen tren bo BraTS nen can du bon chuoi "
            "T1, T1 sau tiem, T2 va T2 FLAIR."
        )
    return thay


def _affine_tu_the(lat: list, zooms: list[float]) -> np.ndarray:
    """Dung ma tran affine tu the DICOM, KHONG dung np.diag(zooms).

    Truoc day ham nay ghi thang np.diag(zooms + [1]) — tuc la khai bao anh nao
    cung nam theo huong RAS, bat ke su that. Anh dung tu BraTS lai nam theo LPS,
    nen file NIfTI sinh ra mo ta sai huong. Khong ai thay gi vi khong doan nao
    doc den huong; den luc them buoc xoay ve huong chuan thi no thanh bay.
    """
    dau = lat[0]
    if not hasattr(dau, "ImageOrientationPatient") or not hasattr(dau, "ImagePositionPatient"):
        # Anh la tu nguon khac, thieu the huong: quay ve cach cu cho chac.
        return np.diag(list(zooms) + [1.0])
    iop = np.array([float(v) for v in dau.ImageOrientationPatient], dtype=float)
    cot, hang = iop[:3], iop[3:]
    goc = np.array([float(v) for v in dau.ImagePositionPatient], dtype=float)

    if len(lat) > 1:
        cuoi = np.array([float(v) for v in lat[-1].ImagePositionPatient], dtype=float)
        buoc = (cuoi - goc) / (len(lat) - 1)
    else:
        buoc = np.cross(cot, hang) * zooms[2]

    lps = np.eye(4)
    lps[:3, 0] = cot * zooms[0]      # truc 0 cua mang chay theo chi so COT
    lps[:3, 1] = hang * zooms[1]     # truc 1 chay theo chi so HANG
    lps[:3, 2] = buoc
    lps[:3, 3] = goc
    # NIfTI dung he RAS, DICOM dung he LPS -> doi dau hai truc dau
    return np.diag([-1.0, -1.0, 1.0, 1.0]) @ lps


def doc_chuoi(thu_muc: Path) -> tuple[np.ndarray, list[float], np.ndarray]:
    """Doc mot chuoi DICOM thanh khoi (X, Y, Z) dung quy uoc cua nifti_to_dicom.py.

    Luc sinh anh, moi lat duoc ghi la `vol[:, :, k].T`. O day phai chuyen vi
    nguoc lai, neu khong khoi se xoay 90 do — nhin anh thi thay ngay nhung mask
    lech thi de bo qua.

    Sap theo InstanceNumber chu khong theo ten tep: ten tep dung thi ra cung ket
    qua, nhung anh tu may chup khac co the dat ten khac han.
    """
    tep = sorted(thu_muc.glob("*.dcm")) or sorted(p for p in thu_muc.iterdir() if p.is_file())
    if not tep:
        raise SystemExit(f"Khong co anh DICOM trong {thu_muc}")

    lat = [pydicom.dcmread(str(f)) for f in tep]
    lat.sort(key=lambda d: int(getattr(d, "InstanceNumber", 0)))

    dau = lat[0]
    khoi = np.stack([d.pixel_array.T for d in lat], axis=2).astype(np.float32)

    # PixelSpacing la [khoang cach hang, khoang cach cot] = [truc Y, truc X]
    ps = [float(v) for v in dau.PixelSpacing]
    day = float(getattr(dau, "SliceThickness", 0) or getattr(dau, "SpacingBetweenSlices", 1))
    zooms = [ps[1], ps[0], day]
    return khoi, zooms, _affine_tu_the(lat, zooms)


def dicom_sang_nifti(ca: Path, ra: Path) -> Path:
    """Doi ca DICOM thanh 4 file NIfTI dung ten ma infer_brats.py tim."""
    ra.mkdir(parents=True, exist_ok=True)
    ten = ca.name
    hinh_dau = None
    for i, (mod, d) in enumerate(tim_chuoi(ca).items()):
        khoi, zooms, affine = doc_chuoi(d)
        if hinh_dau is None:
            hinh_dau = khoi.shape
        elif khoi.shape != hinh_dau:
            raise SystemExit(
                f"Kich thuoc chuoi khong khop: {mod} {khoi.shape} vs {hinh_dau}. "
                "Bon chuoi phai da duoc dong dang ky ve cung mot luoi."
            )
        anh = nib.Nifti1Image(khoi, affine)
        anh.header.set_zooms(tuple(zooms))
        nib.save(anh, str(ra / f"{ten}-{mod}.nii.gz"))
        _bao("doc_anh", 0.05 + 0.05 * (i + 1), f"Đã đọc chuỗi {mod.upper()}")
    return ra


def _thong_tin_benh_nhan(tho: Path) -> tuple[str, str]:
    """Doc ten va ma benh nhan tu thu muc anh tho.

    Phan mem chay ngay tren may benh vien nen bac si PHAI thay ten benh nhan cua
    chinh ho, khong duoc an di — an di thi mo nham ca. Ten nay chi nam tren may
    do, khong di dau ca.
    """
    for f in sorted(tho.rglob("*"))[:4000]:
        if not f.is_file() or f.name.lower().endswith((".nii", ".nii.gz", ".json")):
            continue
        try:
            d = pydicom.dcmread(str(f), stop_before_pixels=True, force=True)
        except Exception:
            continue
        ten = str(getattr(d, "PatientName", "") or "").strip()
        ma = str(getattr(d, "PatientID", "") or "").strip()
        if ten or ma:
            return ten or "Khong ro", ma or "Khong ro"
    return tho.name or "Khong ro", tho.name or "Khong ro"


def _dung_ca_moi(thu_muc_nii: Path, ca_dich: Path, ten_ca: str, tho: Path) -> None:
    """Dung 4 chuoi da xu ly thanh mot ca DICOM moi trong du_lieu.

    Anh tho cua may chup khong dung thang duoc: moi chuoi mot kich thuoc, mot
    huong cat, con nen JPEG-LS. Sau tien xu ly thi ca bon chuoi da ve cung mot
    luoi 1mm, ghi lai thanh DICOM don gian de phan mem doc thang.
    """
    import datetime as dt

    from nifti_to_dicom import SERIES_DESC, convert_series
    from pydicom.uid import generate_uid

    ten_bn, ma_bn = _thong_tin_benh_nhan(tho)
    study_uid = generate_uid()
    luc = dt.datetime.now()

    for mod, (mo_ta_chuoi, so) in SERIES_DESC.items():
        hits = sorted(thu_muc_nii.glob(f"*-{mod}.nii*"))
        if not hits:
            raise SystemExit(f"Thieu chuoi {mod} sau khi tien xu ly")
        convert_series(hits[0], ca_dich / f"{so:02d}_{mod}", study_uid,
                       ma_bn, ten_bn, mo_ta_chuoi, so, luc,
                       study_desc="Ảnh máy chụp, phần mềm tự xử lý")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ca", type=Path, help="Thu muc ca DA XU LY trong du_lieu")
    # Duong thu hai: thu muc tho lay thang tu may chup. Phai chay them 5 buoc
    # tien xu ly roi moi den model, va ket qua ghi thanh MOT CA MOI trong du_lieu
    # chu khong ghi de vao thu muc goc cua benh vien.
    ap.add_argument("--tho", type=Path, help="Thu muc DICOM tho cua may chup")
    ap.add_argument("--du-lieu", type=Path, help="Thu muc du_lieu de ghi ca moi")
    ap.add_argument("--ten-ca", default="", help="Ten ca moi (mac dinh lay theo gio)")
    ap.add_argument("--chon", action="append", default=[], metavar="mod=duong_dan",
                    help="Ep dung mot chuoi cu the, vi du t1n=D:\\ca\\0004")
    # Chi khao sat xem ca tho co nhung chuoi nao roi in JSON va thoat. Giao dien
    # goi cai nay truoc de bac si xac nhan 4 chuoi truoc khi chay that.
    ap.add_argument("--khao-sat", action="store_true")
    ap.add_argument("--ckpt", type=Path, help="Duong dan model .pt")
    ap.add_argument("--device", default=None, help="cpu / cuda (mac dinh: tu chon)")
    ap.add_argument("--roi", type=int, nargs=3, default=[160, 160, 128])
    ap.add_argument("--overlap", type=float, default=0.5)
    ap.add_argument("--giu-tam", action="store_true", help="giu thu muc tam de go loi")
    # Chi dung khi go loi: bo qua buoc AI (mat hai phut) de thu rieng buoc ghi
    # DICOM SEG. Khong dung trong ban phat hanh.
    ap.add_argument("--mask-co-san", type=Path, default=None,
                    help=argparse.SUPPRESS)
    args = ap.parse_args()

    t0 = time.time()
    _them_duong_dan_ma_nguon()

    # --- Duong khao sat: chi xem ca tho co nhung chuoi nao, khong chay model ---
    if args.khao_sat:
        if not args.tho or not args.tho.is_dir():
            raise SystemExit("Can --tho tro vao mot thu muc co that")
        from tien_xu_ly import khao_sat
        print(json.dumps(khao_sat(args.tho), ensure_ascii=False), flush=True)
        return 0

    if not args.ca and not args.tho:
        raise SystemExit("Can --ca (ca da xu ly) hoac --tho (thu muc may chup)")
    if args.ca and args.tho:
        raise SystemExit("Chi duoc chon mot trong --ca hoac --tho")
    if args.tho and not args.du_lieu:
        raise SystemExit("Chay ca tho thi phai co --du-lieu de biet ghi ket qua vao dau")

    goc = args.ca or args.tho
    if not goc.is_dir():
        raise SystemExit(f"Khong thay thu muc ca: {goc}")
    if not args.ckpt or not args.ckpt.is_file():
        raise SystemExit(f"Khong thay model: {args.ckpt}")

    _bao("bat_dau", 0.02, "Đang chuẩn bị…")

    # Nap torch o day chu khong o dau tep: nap mat khoang muoi giay, de o dau
    # thi nguoi dung bam nut xong nhin man hinh dung yen khong biet chuyen gi.
    _bao("nap_thu_vien", 0.05, "Đang nạp thư viện AI…")
    import torch
    from infer_brats import build_model, load_case, predict, to_brats_labels

    thiet_bi = args.device or ("cuda" if torch.cuda.is_available() else "cpu")
    ten_thiet_bi = thiet_bi.upper()
    vram_gb = 0.0
    roi_explicit = any(a == "--roi" or a.startswith("--roi=") for a in sys.argv[1:])
    roi_size = tuple(args.roi)
    sw_batch = 1
    if thiet_bi.startswith("cuda") and torch.cuda.is_available():
        torch.backends.cudnn.benchmark = True
        props = torch.cuda.get_device_properties(0)
        ten_thiet_bi = props.name
        vram_gb = props.total_memory / (1024 ** 3)
        if not roi_explicit and vram_gb >= 8.0:
            roi_size = (224, 224, 144)
            sw_batch = 2
    else:
        thiet_bi = "cpu"
        so_luong = max(1, os.cpu_count() or 4)
        torch.set_num_threads(so_luong)
        ten_thiet_bi = f"CPU ({so_luong} luồng)"

    # Ca tho phai chay them 5 buoc tien xu ly truoc khi den model, nen moc tien
    # do cua phan model phai day ve sau; neu khong thanh tien do se nhay giat.
    tl_nap_model = 0.65 if args.tho else 0.28
    tl_phan_doan = 0.70 if args.tho else 0.30

    tam = Path(tempfile.mkdtemp(prefix="neuroview_ai_"))
    try:
        if args.tho:
            from tien_xu_ly import chay as tien_xu_ly_chay

            ten_ca = args.ten_ca or f"Ca_{time.strftime('%d%m_%H%M%S')}"
            if not TEN_CA_HOP_LE.match(ten_ca):
                raise SystemExit(f"Ten ca khong hop le: {ten_ca}")
            chon_tay: dict[str, str] = {}
            for c in args.chon:
                mod, _, duong_dan = c.partition("=")
                if mod in CHUOI and duong_dan:
                    chon_tay[mod] = duong_dan

            ca_dich = args.du_lieu / ten_ca
            if ca_dich.exists():
                raise SystemExit(f"Da co ca ten {ten_ca} trong phan mem")
            thu_muc_nii = tien_xu_ly_chay(
                args.tho, tam / ten_ca, ten_ca, thiet_bi, chon_tay, _bao)
        else:
            ten_ca = args.ca.name
            ca_dich = args.ca
            _bao("doc_anh", 0.08, "Đang đọc ảnh DICOM…")
            thu_muc_nii = dicom_sang_nifti(args.ca, tam / ten_ca)

        mask_nii = tam / "mask.nii.gz"
        if args.mask_co_san is not None:
            shutil.copyfile(args.mask_co_san, mask_nii)
        else:
            if thiet_bi.startswith("cuda"):
                _bao("nap_model", tl_nap_model,
                     f"Đang nạp model trên GPU ({ten_thiet_bi}, {vram_gb:.0f} GB VRAM)…")
            else:
                _bao("nap_model", tl_nap_model, f"Đang nạp model trên {ten_thiet_bi}…")
            net = build_model(args.ckpt, thiet_bi)
            vol, affine, header = load_case(thu_muc_nii)

            _bao("phan_doan", tl_phan_doan,
                 f"Đang phân đoạn khối u trên {ten_thiet_bi}… bước này lâu nhất, xin chờ."
                 if thiet_bi == "cpu"
                 else f"Đang phân đoạn khối u trên GPU ({ten_thiet_bi})…")
            try:
                probs = predict(net, vol, thiet_bi, roi_size, sw_batch, args.overlap)
            except torch.cuda.OutOfMemoryError:
                torch.cuda.empty_cache()
                _bao("phan_doan", tl_phan_doan,
                     "VRAM không đủ cho cửa sổ lớn, tự chuyển sang cửa sổ 160×160×128…")
                try:
                    probs = predict(net, vol, thiet_bi, (160, 160, 128), 1, args.overlap)
                except torch.cuda.OutOfMemoryError:
                    torch.cuda.empty_cache()
                    thiet_bi = "cpu"
                    so_luong = max(1, os.cpu_count() or 4)
                    torch.set_num_threads(so_luong)
                    ten_thiet_bi = f"CPU ({so_luong} luồng)"
                    _bao("phan_doan", tl_phan_doan,
                         f"GPU hết bộ nhớ, đang chuyển sang suy luận bằng {ten_thiet_bi}…")
                    net = net.to("cpu").eval()
                    probs = predict(net, vol, "cpu", (160, 160, 128), 1, args.overlap)
            if thiet_bi.startswith("cuda") and torch.cuda.is_available():
                torch.cuda.empty_cache()
            seg = to_brats_labels(probs)

            anh = nib.Nifti1Image(seg, affine)
            anh.header.set_zooms(header.get_zooms()[:3])
            nib.save(anh, str(mask_nii))

        # Ca tho chua co anh DICOM nao trong phan mem — phai dung 4 chuoi da xu
        # ly thanh mot ca moi truoc, roi moi dap mask len duoc.
        if args.tho:
            _bao("ghi_anh", 0.86, "Đang đưa ca vào phần mềm…")
            _dung_ca_moi(thu_muc_nii, ca_dich, ten_ca, args.tho)

        _bao("ghi_ket_qua", 0.9, "Đang ghi kết quả…")
        from nifti_to_seg import convert as sang_seg

        ra = ca_dich / THU_MUC_KET_QUA
        if ra.exists():
            shutil.rmtree(ra)
        ra.mkdir(parents=True)
        # Ten phai khac ban mask tinh san kem theo ban cai, kem gio chay de
        # nguoi dung biet dong nao la vua bam.
        thong_tin = sang_seg(
            thu_muc_nii, ca_dich, ra / "seg_ai.dcm", mask=mask_nii,
            mo_ta=f"Phân đoạn AI chạy lúc {time.strftime('%H:%M %d/%m')}",
            so_chuoi=98,
        )

        # Viet lai file mo ta ca. OHIF doc danh sach chuoi tu file JSON nay chu
        # khong quet thu muc, nen khong viet lai thi mask vua sinh co nam day
        # cung khong ai thay. `dung_ca` duyet moi thu muc con nen 98_seg_ai tu
        # duoc nhat vao.
        _bao("cap_nhat_danh_sach", 0.95, "Đang cập nhật danh sách chuỗi…")
        from make_dicomjson import dung_ca

        mo_ta = dung_ca(ca_dich, "__ORIGIN__/du_lieu")
        (ca_dich.parent / f"{ten_ca}.json").write_text(
            json.dumps({"studies": [mo_ta]}, ensure_ascii=False), encoding="utf8")

        giay = time.time() - t0
        print(json.dumps({
            "xong": True,
            "seg": str(thong_tin["file"]),
            "thu_muc": THU_MUC_KET_QUA,
            "ca": ten_ca,
            "giay": round(giay, 1),
            "thiet_bi": thiet_bi,
            "ten_thiet_bi": ten_thiet_bi,
            "the_tich_ml": thong_tin["vung"],
        }, ensure_ascii=False), flush=True)
        return 0
    finally:
        if not args.giu_tam:
            shutil.rmtree(tam, ignore_errors=True)


if __name__ == "__main__":
    # PHAI goi truoc moi thu khac.
    #
    # HD-BET chay tren nnU-Net, ma nnU-Net bat them tien trinh con de xuat ket
    # qua. Ban da dong bang khong co python.exe rieng nen moi tien trinh con la
    # mot lan chay lai CHINH chay_ai.exe, kem theo tham so noi bo cua Python
    # (--multiprocessing-fork ...). Khong co dong nay thi argparse gap tham so
    # la va thoat, con tien trinh cha lai de ra tien trinh con moi — no nhan ra
    # hang tram lan. Chay tu ma nguon khong bao gio lo ra loi nay.
    import multiprocessing

    multiprocessing.freeze_support()

    try:
        raise SystemExit(main())
    except SystemExit as e:
        if e.code not in (0, None):
            print(json.dumps({"loi": str(e.code)}, ensure_ascii=False), flush=True)
        raise
    except Exception as e:
        print(json.dumps({"loi": f"{type(e).__name__}: {e}",
                          "chi_tiet": traceback.format_exc()[-2000:]},
                         ensure_ascii=False), flush=True)
        raise SystemExit(1)
