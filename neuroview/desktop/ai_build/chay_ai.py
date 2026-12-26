"""Chạy AI phân đoạn u não ngay trên máy, cho bản cài NeuroView.

Electron gọi chương trình này, nó làm trọn một vòng:

    DICOM 4 chuỗi  ->  NIfTI  ->  mask  ->  DICOM SEG  ->  OHIF hiện lên

Vì sao phải đi vòng: model ăn NIfTI, còn OHIF chỉ đọc DICOM SEG. Hai bước đầu
cuối là đổi định dạng, bước giữa mới là AI.

    python chay_ai.py --ca <thu_muc_ca> --ckpt <model.pt>

In ra stdout mỗi dòng một bản tin JSON để bên Electron đọc tiến độ:

    {"buoc": "doc_anh", "ty_le": 0.1, "loi_nhan": "Đang đọc ảnh..."}
    {"xong": true, "seg": "...", "giay": 93.4, "the_tich_ml": {...}}

Đường dẫn của người dùng không bao giờ được nối thẳng vào chuỗi lệnh; mọi thứ
đi qua tham số nên không có chuyện chen lệnh.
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

# Bản đã đóng gói ghi stdout bằng bảng mã cp1252 của Windows, gặp chữ "Đ" là
# chết ngay dòng đầu. Phải ép UTF-8 TRƯỚC khi in bất cứ thứ gì. Chạy từ mã nguồn
# không lộ ra lỗi này nên rất dễ tưởng đã xong.
for _luong in (sys.stdout, sys.stderr):
    try:
        _luong.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass

import nibabel as nib
import numpy as np
import pydicom

# Tên thư mục chuỗi trong bản cài: 01_t1n, 02_t1c, 03_t2w, 04_t2f.
# Khóa là đuôi mà `infer_brats.py` đọc.
CHUOI = ["t1n", "t1c", "t2w", "t2f"]

# Thư mục chứa kết quả AI. Để riêng với 99_seg (mask tính sẵn kèm theo bản cài)
# để người dùng phân biệt được cái nào là máy vừa chạy.
THU_MUC_KET_QUA = "98_seg_ai"

# Tên ca mới sinh ra từ ảnh thô sẽ thành tên thư mục và thành một phần địa chỉ
# trang. Chỉ cho chữ, số, gạch ngang và gạch dưới — không có dấu chấm nên không
# viết được '..' để trỏ ngược ra ngoài du_lieu.
TEN_CA_HOP_LE = re.compile(r"^[A-Za-z0-9_-]+$")


def _bao(buoc: str, ty_le: float, loi_nhan: str) -> None:
    """Báo tiến độ cho Electron. Phải xả đệm ngay, không thì nó nằm trong bộ đệm
    cho đến lúc chương trình kết thúc và thanh tiến độ vô dụng."""
    print(json.dumps({"buoc": buoc, "ty_le": ty_le, "loi_nhan": loi_nhan},
                     ensure_ascii=False), flush=True)


def _them_duong_dan_ma_nguon() -> None:
    """Khi chạy từ mã nguồn (chưa đóng gói) thì trỏ vào inference/ và ohif/.

    Bản đã đóng gói không cần, vì PyInstaller đã nhét sẵn các module đó vào.
    """
    if getattr(sys, "frozen", False):
        return
    goc = Path(__file__).resolve().parents[2]
    for thu_muc in ("inference", "ohif"):
        p = str(goc / thu_muc)
        if p not in sys.path:
            sys.path.insert(0, p)


def tim_chuoi(ca: Path) -> dict[str, Path]:
    """Tìm 4 thư mục chuỗi trong một ca. Khớp theo đuôi tên, không theo số thứ tự."""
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
    """Dựng ma trận affine từ thẻ DICOM, KHÔNG dùng np.diag(zooms).

    Trước đây hàm này ghi thẳng np.diag(zooms + [1]) — tức là khai báo ảnh nào
    cũng nằm theo hướng RAS, bất kể sự thật. Ảnh dựng từ BraTS lại nằm theo LPS,
    nên file NIfTI sinh ra mô tả sai hướng. Không ai thấy gì vì không đoạn nào
    đọc đến hướng; đến lúc thêm bước xoay về hướng chuẩn thì nó thành bẫy.
    """
    dau = lat[0]
    if not hasattr(dau, "ImageOrientationPatient") or not hasattr(dau, "ImagePositionPatient"):
        # Ảnh lạ từ nguồn khác, thiếu thẻ hướng: quay về cách cũ cho chắc.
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
    lps[:3, 0] = cot * zooms[0]      # trục 0 của mảng chạy theo chỉ số CỘT
    lps[:3, 1] = hang * zooms[1]     # trục 1 chạy theo chỉ số HÀNG
    lps[:3, 2] = buoc
    lps[:3, 3] = goc
    # NIfTI dùng hệ RAS, DICOM dùng hệ LPS -> đổi dấu hai trục đầu
    return np.diag([-1.0, -1.0, 1.0, 1.0]) @ lps


def doc_chuoi(thu_muc: Path) -> tuple[np.ndarray, list[float], np.ndarray]:
    """Đọc một chuỗi DICOM thành khối (X, Y, Z) đúng quy ước của nifti_to_dicom.py.

    Lúc sinh ảnh, mỗi lát được ghi là `vol[:, :, k].T`. Ở đây phải chuyển vị
    ngược lại, nếu không khối sẽ xoay 90 độ — nhìn ảnh thì thấy ngay nhưng mask
    lệch thì dễ bỏ qua.

    Sắp theo InstanceNumber chứ không theo tên tệp: tên tệp đúng thì ra cùng kết
    quả, nhưng ảnh từ máy chụp khác có thể đặt tên khác hẳn.
    """
    tep = sorted(thu_muc.glob("*.dcm")) or sorted(p for p in thu_muc.iterdir() if p.is_file())
    if not tep:
        raise SystemExit(f"Khong co anh DICOM trong {thu_muc}")

    lat = [pydicom.dcmread(str(f)) for f in tep]
    lat.sort(key=lambda d: int(getattr(d, "InstanceNumber", 0)))

    dau = lat[0]
    khoi = np.stack([d.pixel_array.T for d in lat], axis=2).astype(np.float32)

    # PixelSpacing là [khoảng cách hàng, khoảng cách cột] = [trục Y, trục X]
    ps = [float(v) for v in dau.PixelSpacing]
    day = float(getattr(dau, "SliceThickness", 0) or getattr(dau, "SpacingBetweenSlices", 1))
    zooms = [ps[1], ps[0], day]
    return khoi, zooms, _affine_tu_the(lat, zooms)


def dicom_sang_nifti(ca: Path, ra: Path) -> Path:
    """Đổi ca DICOM thành 4 file NIfTI đúng tên mà infer_brats.py tìm."""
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
    """Đọc tên và mã bệnh nhân từ thư mục ảnh thô.

    Phần mềm chạy ngay trên máy bệnh viện nên bác sĩ PHẢI thấy tên bệnh nhân của
    chính họ, không được ẩn đi — ẩn đi thì mở nhầm ca. Tên này chỉ nằm trên máy
    đó, không đi đâu cả.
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
    """Dựng 4 chuỗi đã xử lý thành một ca DICOM mới trong du_lieu.

    Ảnh thô của máy chụp không dùng thẳng được: mỗi chuỗi một kích thước, một
    hướng cắt, còn nén JPEG-LS. Sau tiền xử lý thì cả bốn chuỗi đã về cùng một
    lưới 1mm, ghi lại thành DICOM đơn giản để phần mềm đọc thẳng.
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
    # Đường thứ hai: thư mục thô lấy thẳng từ máy chụp. Phải chạy thêm 5 bước
    # tiền xử lý rồi mới đến model, và kết quả ghi thành MỘT CA MỚI trong du_lieu
    # chứ không ghi đè vào thư mục gốc của bệnh viện.
    ap.add_argument("--tho", type=Path, help="Thu muc DICOM tho cua may chup")
    ap.add_argument("--du-lieu", type=Path, help="Thu muc du_lieu de ghi ca moi")
    ap.add_argument("--ten-ca", default="", help="Ten ca moi (mac dinh lay theo gio)")
    ap.add_argument("--chon", action="append", default=[], metavar="mod=duong_dan",
                    help="Ep dung mot chuoi cu the, vi du t1n=D:\\ca\\0004")
    # Chỉ khảo sát xem ca thô có những chuỗi nào rồi in JSON và thoát. Giao diện
    # gọi cái này trước để bác sĩ xác nhận 4 chuỗi trước khi chạy thật.
    ap.add_argument("--khao-sat", action="store_true")
    ap.add_argument("--ckpt", type=Path, help="Duong dan model .pt")
    ap.add_argument("--device", default=None, help="cpu / cuda (mac dinh: tu chon)")
    ap.add_argument("--roi", type=int, nargs=3, default=[160, 160, 128])
    ap.add_argument("--overlap", type=float, default=0.5)
    ap.add_argument("--giu-tam", action="store_true", help="giu thu muc tam de go loi")
    # Chỉ dùng khi gỡ lỗi: bỏ qua bước AI (mất hai phút) để thử riêng bước ghi
    # DICOM SEG. Không dùng trong bản phát hành.
    ap.add_argument("--mask-co-san", type=Path, default=None,
                    help=argparse.SUPPRESS)
    args = ap.parse_args()

    t0 = time.time()
    _them_duong_dan_ma_nguon()

    # --- Đường khảo sát: chỉ xem ca thô có những chuỗi nào, không chạy model ---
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

    # Nạp torch ở đây chứ không ở đầu tệp: nạp mất khoảng mười giây, để ở đầu
    # thì người dùng bấm nút xong nhìn màn hình đứng yên không biết chuyện gì.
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

    # Ca thô phải chạy thêm 5 bước tiền xử lý trước khi đến model, nên mốc tiến
    # độ của phần model phải đẩy về sau; nếu không thanh tiến độ sẽ nhảy giật.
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

        # Ca thô chưa có ảnh DICOM nào trong phần mềm — phải dựng 4 chuỗi đã xử
        # lý thành một ca mới trước, rồi mới đắp mask lên được.
        if args.tho:
            _bao("ghi_anh", 0.86, "Đang đưa ca vào phần mềm…")
            _dung_ca_moi(thu_muc_nii, ca_dich, ten_ca, args.tho)

        _bao("ghi_ket_qua", 0.9, "Đang ghi kết quả…")
        from nifti_to_seg import convert as sang_seg

        ra = ca_dich / THU_MUC_KET_QUA
        if ra.exists():
            shutil.rmtree(ra)
        ra.mkdir(parents=True)
        # Tên phải khác bản mask tính sẵn kèm theo bản cài, kèm giờ chạy để
        # người dùng biết dòng nào là vừa bấm.
        thong_tin = sang_seg(
            thu_muc_nii, ca_dich, ra / "seg_ai.dcm", mask=mask_nii,
            mo_ta=f"Phân đoạn AI chạy lúc {time.strftime('%H:%M %d/%m')}",
            so_chuoi=98,
        )

        # Viết lại file mô tả ca. OHIF đọc danh sách chuỗi từ file JSON này chứ
        # không quét thư mục, nên không viết lại thì mask vừa sinh có nằm đấy
        # cũng không ai thấy. `dung_ca` duyệt mọi thư mục con nên 98_seg_ai tự
        # được nhặt vào.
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
    # PHẢI gọi trước mọi thứ khác.
    #
    # HD-BET chạy trên nnU-Net, mà nnU-Net bật thêm tiến trình con để xuất kết
    # quả. Bản đã đóng băng không có python.exe riêng nên mỗi tiến trình con là
    # một lần chạy lại CHÍNH chay_ai.exe, kèm theo tham số nội bộ của Python
    # (--multiprocessing-fork ...). Không có dòng này thì argparse gặp tham số
    # lạ và thoát, còn tiến trình cha lại đẻ ra tiến trình con mới — nó nhân ra
    # hàng trăm lần. Chạy từ mã nguồn không bao giờ lộ ra lỗi này.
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
