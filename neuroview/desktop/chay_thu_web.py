"""Chạy thử bộ giao diện đã dựng kèm đầy đủ chức năng AI và tích hợp RIS, không cần Electron.

    python desktop/chay_thu_web.py            # mở http://127.0.0.1:8899

Ưu tiên dùng Starlette + Uvicorn (HTTP/1.1 keep-alive, Range 206 chuẩn cho OHIF 3D),
tự động quay về http.server HTTP/1.1 nếu môi trường chưa cài uvicorn.
"""
from __future__ import annotations

import argparse
import asyncio
import http.server
import ipaddress
import json
import os
import re
import shutil
import socket
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlparse

DESKTOP = Path(__file__).resolve().parent
ROOT = DESKTOP.parent


def _tim_tai_nguyen_mac_dinh() -> tuple[Path, Path, Path, Path]:
    """Tìm giao_dien (ưu tiên ổ cứng NTFS), du_lieu_ghi (NTFS), du_lieu_goc và model .pt."""
    ung_vien_ai = [
        ROOT,
        ROOT.parents[1] / "AI" if len(ROOT.parents) > 1 else ROOT,
        ROOT.parents[2] / "AI" if len(ROOT.parents) > 2 else ROOT,
        Path(r"I:\My Drive\bcse\sandbox\vju_mri_web\AI"),
    ]

    # 1. Giao diện: ưu tiên bản dist có sẵn trên ổ NTFS (tránh đọc 222 file từ Google Drive)
    env_gd = os.environ.get("NEUROVIEW_GIAO_DIEN", "").strip()
    giao_dien: Path | None = Path(env_gd) if env_gd else None
    if giao_dien is None or not (giao_dien / "index.html").is_file():
        dist_ntfs = Path(r"C:\ohif_build\OHIF_Viewers\platform\app\dist")
        if (dist_ntfs / "index.html").is_file() and (dist_ntfs / "app-config.js").is_file():
            try:
                if "__ORIGIN__" in (dist_ntfs / "app-config.js").read_text(encoding="utf-8", errors="ignore"):
                    giao_dien = dist_ntfs
            except Exception:
                pass
    if giao_dien is None or not (giao_dien / "index.html").is_file():
        giao_dien = DESKTOP / "giao_dien"
        if not (giao_dien / "index.html").is_file():
            for goc_ai in ung_vien_ai:
                cand = goc_ai / "desktop" / "giao_dien"
                if (cand / "index.html").is_file():
                    giao_dien = cand
                    break

    # 2. Dữ liệu gốc (chứa ca mẫu BraTS-GLI-01748-000 đi kèm)
    du_lieu_goc = DESKTOP / "du_lieu"
    if not du_lieu_goc.is_dir():
        for goc_ai in ung_vien_ai:
            cand = goc_ai / "desktop" / "du_lieu"
            if cand.is_dir():
                du_lieu_goc = cand
                break

    # 3. Dữ liệu ghi runtime trên NTFS cục bộ (không ghi 620 file .dcm lên Google Drive
    #    và không để ảnh bệnh nhân lọt vào thư mục đóng gói desktop/du_lieu)
    env_dl = os.environ.get("NEUROVIEW_DU_LIEU", "").strip()
    if env_dl:
        du_lieu_ghi = Path(env_dl)
    else:
        du_lieu_ghi = Path(os.environ.get("LOCALAPPDATA") or tempfile.gettempdir()) / "NeuroView" / "du_lieu"
    du_lieu_ghi.mkdir(parents=True, exist_ok=True)

    # 4. Trọng số model .pt
    env_model = os.environ.get("NEUROVIEW_MODEL", "").strip()
    model = Path(env_model) if env_model else (
        DESKTOP / "ai" / "model.pt"
        if (DESKTOP / "ai" / "model.pt").is_file()
        else ROOT / "model_brats_gli_dice0.9017.pt"
    )
    if not model.is_file():
        for goc_ai in ung_vien_ai:
            for cand in (
                goc_ai / "desktop" / "ai" / "model.pt",
                goc_ai / "model_brats_gli_dice0.9017.pt",
            ):
                if cand.is_file():
                    model = cand
                    break
            if model.is_file():
                break

    return giao_dien, du_lieu_ghi, du_lieu_goc, model


GIAO_DIEN, DU_LIEU_GHI, DU_LIEU_GOC, MODEL_MAC_DINH = _tim_tai_nguyen_mac_dinh()
DU_LIEU = DU_LIEU_GHI
CHAY_AI_PY = DESKTOP / "ai_build" / "chay_ai.py"
NAP_CA_RIS_PY = DESKTOP / "ai_build" / "nap_ca_ris.py"
RIS_INDEX_FILE = ".ris_cases_index.json"
_TAILSCALE_PATTERN = (
    r"(?:localhost|127\.0\.0\.1"
    r"|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}"
    r"|\[fd7a:115c:a1e0:[0-9a-f:]+\]"
    r"|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net"
    r"|1ada2000)"
)
CORS_ORIGIN_HOP_LE = re.compile(rf"^https?://{_TAILSCALE_PATTERN}(?::\d+)?$", re.IGNORECASE)
HOST_HOP_LE = re.compile(rf"^{_TAILSCALE_PATTERN}(?::\d+)?$", re.IGNORECASE)
_NET_TAILSCALE_V4 = ipaddress.ip_network("100.64.0.0/10")
_NET_TAILSCALE_V6 = ipaddress.ip_network("fd7a:115c:a1e0::/48")


def _ip_duoc_phep(ip_raw: str | None) -> bool:
    """Chỉ cho phép truy cập từ localhost hoặc mạng ảo nội bộ Tailscale (100.64.0.0/10, fd7a:115c:a1e0::/48)."""
    if not ip_raw:
        return False
    clean = ip_raw.strip().strip("[]")
    if clean.lower().startswith("::ffff:"):
        clean = clean[7:]
    try:
        addr = ipaddress.ip_address(clean)
    except ValueError:
        return False
    if addr.is_loopback:
        return True
    if addr.version == 4:
        return addr in _NET_TAILSCALE_V4
    return addr in _NET_TAILSCALE_V6


def _goc_tu_host(host_hdr: str | None, fallback_goc: str) -> str:
    """Suy ra origin động theo Host header hợp lệ (giữ nguyên 127.0.0.1 khi truy cập local, đổi sang IP/DNS Tailscale khi truy cập từ xa)."""
    if host_hdr:
        h = host_hdr.strip()
        if HOST_HOP_LE.match(h):
            return f"http://{h}"
    return fallback_goc

KIEU_TEP = {
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".wasm": "application/wasm",
    ".html": "text/html; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".dcm": "application/dicom",
}

TEN_CA_HOP_LE = re.compile(r"^[A-Za-z0-9_-]+$")
MODULE_HOP_LE = {"t1n", "t1c", "t2w", "t2f"}

luot_ai: dict[str, dict] = {}
dang_chay_ai: str | None = None
luot_nap: dict[str, dict] = {}
thu_muc_tho_da_chon: set[Path] = set()
khoa_ai = threading.Lock()
khoa_index = threading.Lock()
_phan_cung_cache: dict | None = None


def _cac_thu_muc_du_lieu() -> list[Path]:
    ds: list[Path] = []
    for p in (DU_LIEU_GHI, DU_LIEU_GOC):
        if p and p.is_dir():
            rp = p.resolve()
            if all(rp != x.resolve() for x in ds):
                ds.append(p)
    return ds


def _trong_thu_muc(goc: Path, dich: Path) -> bool:
    try:
        dich.resolve().relative_to(goc.resolve())
        return True
    except ValueError:
        return False


def _tim_tep_du_lieu(rel_path: str) -> Path | None:
    rel = rel_path.lstrip("/\\")
    for goc in _cac_thu_muc_du_lieu():
        cand = goc / rel
        if _trong_thu_muc(goc, cand) and cand.is_file():
            return cand
    return None


def _tim_thu_muc_ca(ten_ca: str) -> Path | None:
    for goc in _cac_thu_muc_du_lieu():
        cand = goc / ten_ca
        if _trong_thu_muc(goc, cand) and cand.is_dir():
            return cand
    return None


def _thong_tin_phan_cung() -> dict:
    """Kiểm tra phần cứng chạy model (GPU CUDA hay CPU) một lần và lưu đệm."""
    global _phan_cung_cache
    if _phan_cung_cache is not None:
        return _phan_cung_cache
    info = {
        "thietBi": "cpu",
        "tenThietBi": f"CPU ({os.cpu_count() or 1} luồng)",
        "vramGb": 0.0,
    }
    try:
        import torch
        if torch.cuda.is_available():
            props = torch.cuda.get_device_properties(0)
            vram = round(props.total_memory / (1024 ** 3), 1)
            info = {
                "thietBi": "cuda",
                "tenThietBi": f"{props.name} ({vram} GB VRAM)",
                "vramGb": vram,
            }
    except Exception:
        pass
    _phan_cung_cache = info
    return info


def _lay_ckpt_nhanh(ckpt: Path) -> Path:
    """Sao lưu trọng số model sang ổ SSD cục bộ (C:) nếu đang nằm ngoài ổ C: (ổ mạng/Google Drive...)."""
    if not ckpt.is_file():
        return ckpt
    if str(ckpt.resolve()).lower().startswith("c:\\"):
        return ckpt
    try:
        base_cache = Path(os.environ.get("LOCALAPPDATA") or tempfile.gettempdir()) / "NeuroView" / "cache"
        base_cache.mkdir(parents=True, exist_ok=True)
        dich = base_cache / ckpt.name
        kich_thuoc = ckpt.stat().st_size
        if dich.is_file() and dich.stat().st_size == kich_thuoc:
            return dich
        tam = base_cache / f".{ckpt.name}.tmp"
        shutil.copy2(ckpt, tam)
        tam.replace(dich)
        print(f"[CACHE] Da sao luu model sang SSD cuc bo: {dich}", flush=True)
        return dich
    except Exception as e:
        print(f"[CACHE] Bo qua cache SSD ({e}), dung truc tiep {ckpt}", flush=True)
        return ckpt


def _doc_ris_index() -> dict:
    p = DU_LIEU_GHI / RIS_INDEX_FILE
    if not p.is_file():
        return {"by_uid": {}, "by_accession": {}}
    try:
        d = json.loads(p.read_text(encoding="utf-8"))
        if isinstance(d, dict):
            d.setdefault("by_uid", {})
            d.setdefault("by_accession", {})
            return d
    except Exception:
        pass
    return {"by_uid": {}, "by_accession": {}}


def _luu_ris_index(data: dict) -> None:
    DU_LIEU_GHI.mkdir(parents=True, exist_ok=True)
    p = DU_LIEU_GHI / RIS_INDEX_FILE
    tam = DU_LIEU_GHI / f"{RIS_INDEX_FILE}.tmp"
    tam.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tam.replace(p)


def _ghi_nhan_ca_ris(uid: str, thong_tin: dict) -> None:
    with khoa_index:
        idx = _doc_ris_index()
        acc = str(thong_tin.get("accession_number") or "").strip()
        if acc:
            old_uid = idx["by_accession"].get(acc)
            if old_uid and old_uid != uid:
                idx["by_uid"].pop(old_uid, None)
            idx["by_accession"][acc] = uid
        idx["by_uid"][uid] = thong_tin
        _luu_ris_index(idx)


def _tra_cuu_ca_theo_uid(uid: str) -> tuple[str, str] | None:
    """Trả về (ten_ca, study_instance_uid) nếu UID khớp ca trong kho dữ liệu."""
    uid = uid.strip()
    if not uid:
        return None
    with khoa_index:
        idx = _doc_ris_index()
        muc = idx.get("by_uid", {}).get(uid)
        if isinstance(muc, dict):
            ten_ca = str(muc.get("ten_ca") or "")
            if ten_ca and _tim_tep_du_lieu(f"{ten_ca}.json") is not None:
                return ten_ca, uid

    for goc in _cac_thu_muc_du_lieu():
        for tep_json in sorted(goc.glob("*.json"), key=lambda p: p.name.lower()):
            ten = tep_json.stem
            if not TEN_CA_HOP_LE.match(ten):
                continue
            try:
                head = tep_json.read_text(encoding="utf-8", errors="ignore")[:8192]
                m = re.search(r'"StudyInstanceUID"\s*:\s*"([^"]+)"', head)
                if m and m.group(1) == uid:
                    _ghi_nhan_ca_ris(uid, {"ten_ca": ten})
                    return ten, uid
            except Exception:
                continue
    return None


def _giai_ma_mo_ca(uid: str, goc_url: str) -> str:
    khop = _tra_cuu_ca_theo_uid(uid) if uid else None
    if khop:
        ten_ca, real_uid = khop
        json_url = f"{goc_url}/du_lieu/{ten_ca}.json"
        return (
            f"{goc_url}/segmentation/dicomjson"
            f"?url={quote(json_url, safe='')}"
            f"&StudyInstanceUIDs={quote(real_uid, safe='')}"
        )
    # Giữ nguyên thiết kế HomeRedirectRoute tại '/' cho các ca mẫu chưa nạp riêng
    return f"{goc_url}/"


def _liet_ke_danh_sach_ca() -> list[dict]:
    thay: dict[str, dict] = {}
    for goc in _cac_thu_muc_du_lieu():
        for tep_json in sorted(goc.glob("*.json"), key=lambda p: p.name.lower()):
            ten = tep_json.stem
            if not TEN_CA_HOP_LE.match(ten) or ten in thay:
                continue
            thu_muc_ca = goc / ten
            thay[ten] = {
                "ten": ten,
                "co_seg_ai": (thu_muc_ca / "98_seg_ai").is_dir(),
                "co_seg_mau": (thu_muc_ca / "99_seg").is_dir(),
            }
    return [thay[k] for k in sorted(thay.keys(), key=str.lower)]


def _duyet_thu_muc(raw_p: str) -> tuple[int, dict]:
    goi_y = []
    goc_ai_ds = ROOT / "dataset" / "ASNR-MICCAI-BraTS2023-GLI-Challenge-TrainingData"
    if not goc_ai_ds.is_dir():
        goc_ai_ds = Path(r"I:\My Drive\bcse\sandbox\vju_mri_web\AI\dataset\ASNR-MICCAI-BraTS2023-GLI-Challenge-TrainingData")
    goc_dicom_out = ROOT / "ohif" / "dicom_out"
    if not goc_dicom_out.is_dir():
        goc_dicom_out = Path(r"I:\My Drive\bcse\sandbox\vju_mri_web\AI\ohif\dicom_out")

    for nhan, p_goi_y in [
        ("Dataset trong dự án (AI/dataset)", goc_ai_ds),
        ("BraTS 2023 (Downloads)", Path(r"C:\Users\User02\Downloads\ASNR-MICCAI-BraTS2023-GLI-Challenge-TrainingData\ASNR-MICCAI-BraTS2023-GLI-Challenge-TrainingData")),
        ("Ca DICOM mẫu (ohif/dicom_out)", goc_dicom_out),
        ("Downloads", Path.home() / "Downloads"),
        ("Desktop", Path.home() / "Desktop"),
        ("Thư mục dự án AI", ROOT),
    ]:
        if p_goi_y.is_dir():
            goi_y.append({"nhan": nhan, "duong_dan": str(p_goi_y)})

    hien_tai = Path(raw_p) if raw_p else (Path(goi_y[0]["duong_dan"]) if goi_y else Path.home())
    if not hien_tai.is_dir():
        return 400, {"loi": f"Không tìm thấy thư mục: {hien_tai}", "goi_y": goi_y}

    con = []
    so_tep_nii = 0
    so_tep_dcm = 0
    try:
        for p in sorted(hien_tai.iterdir(), key=lambda x: (not x.is_dir(), x.name.lower()))[:300]:
            low = p.name.lower()
            if low.endswith((".nii", ".nii.gz")):
                so_tep_nii += 1
            elif p.is_file() and low.endswith(".dcm"):
                so_tep_dcm += 1
            elif p.is_dir():
                con.append({"ten": p.name, "duong_dan": str(p)})
    except Exception as e:
        return 500, {"loi": str(e), "goi_y": goi_y}

    cha = str(hien_tai.parent) if hien_tai.parent != hien_tai else ""
    return 200, {
        "hien_tai": str(hien_tai),
        "cha": cha,
        "thu_muc_con": con,
        "goi_y": goi_y,
        "so_tep_nii": so_tep_nii,
        "so_tep_dcm": so_tep_dcm,
    }


def _loc_chon(chon: dict | None) -> dict[str, str]:
    ra: dict[str, str] = {}
    if not isinstance(chon, dict):
        return ra
    for mod, duong_dan in chon.items():
        if mod not in MODULE_HOP_LE or not isinstance(duong_dan, str):
            continue
        p = Path(duong_dan)
        if any(_trong_thu_muc(t, p) for t in thu_muc_tho_da_chon):
            ra[mod] = duong_dan
    return ra


def _khao_sat_thu_muc_tho(duong_dan: Path) -> dict:
    env = os.environ.copy()
    env["PYTHONIOENCODING"] = "utf-8"
    tien = subprocess.run(
        [sys.executable, str(CHAY_AI_PY), "--khao-sat", "--tho", str(duong_dan)],
        capture_output=True, text=True, encoding="utf-8", errors="replace", env=env,
    )
    dong = [d.strip() for d in tien.stdout.splitlines() if d.strip().startswith("{")]
    if not dong:
        return {"loi": f"Không đọc được danh sách chuỗi. {tien.stderr[-300:]}"}
    try:
        return json.loads(dong[-1])
    except Exception as e:
        return {"loi": f"Không đọc được danh sách chuỗi: {e}"}


def _xu_ly_chon_thu_muc(tho_str: str) -> tuple[int, dict]:
    if not CHAY_AI_PY.is_file():
        return 503, {"loi": "Không tìm thấy chay_ai.py."}
    chon = tho_str.strip()
    if not chon:
        return 200, {"huy": True}
    tho = Path(chon)
    if not tho.is_dir():
        return 400, {"loi": f"Không tìm thấy thư mục: {tho}"}
    thu_muc_tho_da_chon.add(tho)
    khao = _khao_sat_thu_muc_tho(tho)
    return (500 if khao.get("loi") else 200), {"tho": str(tho), **khao}


def _bat_dau_chay_ai(yeu_cau: dict, ckpt: Path) -> dict:
    global dang_chay_ai
    la_tho = bool(yeu_cau.get("tho"))
    ban = {
        "ca": yeu_cau["tenCa"] if la_tho else yeu_cau["ca"],
        "tho": la_tho,
        "buoc": "bat_dau",
        "tyLe": 0,
        "loiNhan": "Đang khởi động…",
        "xong": False,
        "loi": None,
        "ketQua": None,
        "batDau": time.time(),
    }

    def _luong_chay():
        global dang_chay_ai
        env = os.environ.copy()
        env["PYTHONIOENCODING"] = "utf-8"
        ten_hien = ban["ca"]
        try:
            ckpt_chay = _lay_ckpt_nhanh(ckpt)
            tham_so = [sys.executable, str(CHAY_AI_PY)]
            if la_tho:
                DU_LIEU_GHI.mkdir(parents=True, exist_ok=True)
                tham_so += [
                    "--tho", str(yeu_cau["tho"]),
                    "--du-lieu", str(DU_LIEU_GHI),
                    "--ten-ca", str(yeu_cau["tenCa"]),
                    "--ckpt", str(ckpt_chay),
                ]
            else:
                ca_dich = DU_LIEU_GHI / ten_hien
                if not ca_dich.is_dir():
                    ca_goc = _tim_thu_muc_ca(ten_hien)
                    if ca_goc is None:
                        raise RuntimeError(f"Không tìm thấy thư mục ca {ten_hien}")
                    ban["loiNhan"] = "Đang sao lưu ca mẫu sang bộ nhớ đệm SSD cục bộ…"
                    DU_LIEU_GHI.mkdir(parents=True, exist_ok=True)
                    shutil.copytree(ca_goc, ca_dich)
                tham_so += [
                    "--ca", str(ca_dich),
                    "--ckpt", str(ckpt_chay),
                ]
            for mod, duong_dan in (yeu_cau.get("chon") or {}).items():
                tham_so += ["--chon", f"{mod}={duong_dan}"]

            tien = subprocess.Popen(
                tham_so,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                errors="replace",
                env=env,
            )
            stderr_chunks: list[str] = []
            stderr_len = 0

            def _doc_stderr():
                nonlocal stderr_len
                if tien.stderr is None:
                    return
                for line in tien.stderr:
                    stderr_chunks.append(line)
                    stderr_len += len(line)
                    while stderr_len > 4000 and len(stderr_chunks) > 1:
                        stderr_len -= len(stderr_chunks.pop(0))

            t_err = threading.Thread(target=_doc_stderr, daemon=True)
            t_err.start()

            assert tien.stdout is not None
            for dong in tien.stdout:
                s = dong.strip()
                if not s.startswith("{"):
                    continue
                try:
                    tin = json.loads(s)
                except Exception:
                    continue
                if tin.get("xong"):
                    ban["xong"] = True
                    ban["tyLe"] = 1
                    ban["loiNhan"] = "Xong"
                    ban["ketQua"] = tin
                    print(f"[AI {ten_hien}] 100% - Xong ({tin.get('giay', '?')}s, {tin.get('ten_thiet_bi', '?')})", flush=True)
                elif tin.get("loi"):
                    ban["xong"] = True
                    ban["loi"] = tin["loi"]
                    print(f"[AI {ten_hien}] LOI - {tin['loi']}", flush=True)
                else:
                    ban["buoc"] = tin.get("buoc", ban["buoc"])
                    ban["tyLe"] = tin.get("ty_le", ban["tyLe"])
                    ban["loiNhan"] = tin.get("loi_nhan", ban["loiNhan"])
                    print(
                        f"[AI {ten_hien}] {round(float(ban['tyLe']) * 100):3d}% - {ban['loiNhan']}",
                        flush=True,
                    )

            ma = tien.wait()
            t_err.join(timeout=2.0)
            stderr_out = "".join(stderr_chunks)[-4000:]
            if not ban["xong"]:
                ban["xong"] = True
                ban["loi"] = f"Chương trình AI dừng bất thường (mã {ma}). {stderr_out[-300:]}"
                print(f"[AI {ten_hien}] DUNG BAT THUONG (ma {ma})", flush=True)
        except Exception as e:
            ban["xong"] = True
            ban["loi"] = f"Không chạy được chương trình AI: {e}"
            print(f"[AI {ten_hien}] LOI - {e}", flush=True)
        finally:
            ban["giay"] = round(time.time() - ban["batDau"])
            with khoa_ai:
                dang_chay_ai = None

    threading.Thread(target=_luong_chay, daemon=True).start()
    return ban


def _xu_ly_chay_ai(yeu_cau: dict, ckpt: Path) -> tuple[int, dict]:
    global dang_chay_ai
    if not CHAY_AI_PY.is_file() or not ckpt.is_file():
        return 503, {"loi": f"Thiếu script AI hoặc trọng số model ({ckpt})."}

    with khoa_ai:
        if dang_chay_ai:
            return 409, {"loi": "Đang có một lượt chạy khác, xin chờ."}

        if yeu_cau.get("tho"):
            tho = Path(str(yeu_cau["tho"]))
            if tho not in thu_muc_tho_da_chon and not tho.is_dir():
                return 400, {"loi": "Thư mục này chưa được chọn hoặc không tồn tại"}
            ten_ca = str(yeu_cau.get("tenCa") or f"Ca_{int(time.time())}")
            if not TEN_CA_HOP_LE.match(ten_ca):
                return 400, {"loi": "Tên ca không hợp lệ"}
            if (DU_LIEU_GHI / ten_ca).exists():
                return 409, {"loi": f"Đã có ca tên {ten_ca}"}
            chay = {"tho": str(tho), "tenCa": ten_ca, "chon": _loc_chon(yeu_cau.get("chon"))}
        else:
            ten_ca = str(yeu_cau.get("ca") or "")
            if not TEN_CA_HOP_LE.match(ten_ca):
                return 400, {"loi": "Tên ca không hợp lệ"}
            if _tim_thu_muc_ca(ten_ca) is None:
                return 404, {"loi": f"Không tìm thấy ca {ten_ca}"}
            chay = {"ca": ten_ca}

        ma = f"ai_{int(time.time() * 1000)}"
        dang_chay_ai = ma
        luot_ai[ma] = _bat_dau_chay_ai(chay, ckpt)
        return 202, {"ma": ma}


def _bat_dau_nap_ca_ris(yeu_cau: dict, goc_url: str) -> dict:
    ten_ca = yeu_cau["ten_ca"]
    ban = {
        "tenCa": ten_ca,
        "buoc": "bat_dau",
        "tyLe": 0.02,
        "loiNhan": "Đang khởi tạo tiến trình nạp ảnh…",
        "xong": False,
        "loi": None,
        "ketQua": None,
        "batDau": time.time(),
    }

    DU_LIEU_GHI.mkdir(parents=True, exist_ok=True)
    tham_so = [
        sys.executable,
        str(NAP_CA_RIS_PY),
        "--tho", str(yeu_cau["tho"]),
        "--du-lieu", str(DU_LIEU_GHI),
        "--ten-ca", ten_ca,
        "--ma-bn", str(yeu_cau.get("patient_code") or ten_ca),
        "--ten-bn", str(yeu_cau.get("patient_name") or ten_ca),
        "--accession", str(yeu_cau.get("accession_number") or ""),
        "--mo-ta", str(yeu_cau.get("study_description") or "Chụp MRI sọ não"),
    ]
    for mod, duong_dan in (yeu_cau.get("chon") or {}).items():
        tham_so += ["--chon", f"{mod}={duong_dan}"]

    def _luong_nap():
        env = os.environ.copy()
        env["PYTHONIOENCODING"] = "utf-8"
        try:
            tien = subprocess.Popen(
                tham_so,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                errors="replace",
                env=env,
            )
            stderr_chunks: list[str] = []

            def _doc_err():
                if tien.stderr is None:
                    return
                for dong in tien.stderr:
                    stderr_chunks.append(dong)
                    if len(stderr_chunks) > 80:
                        stderr_chunks.pop(0)

            t_err = threading.Thread(target=_doc_err, daemon=True)
            t_err.start()

            assert tien.stdout is not None
            for dong in tien.stdout:
                s = dong.strip()
                if not s.startswith("{"):
                    continue
                try:
                    tin = json.loads(s)
                except Exception:
                    continue
                if tin.get("xong"):
                    uid = str(tin["study_instance_uid"])
                    _ghi_nhan_ca_ris(uid, {
                        "ten_ca": ten_ca,
                        "study_id": yeu_cau.get("study_id"),
                        "accession_number": yeu_cau.get("accession_number"),
                        "patient_code": yeu_cau.get("patient_code"),
                        "patient_name": yeu_cau.get("patient_name"),
                        "so_chuoi": tin.get("so_chuoi"),
                        "so_anh": tin.get("so_anh"),
                        "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    })
                    tin["viewer_url"] = f"{goc_url}/mo-ca?uid={quote(uid, safe='')}"
                    ban["xong"] = True
                    ban["tyLe"] = 1
                    ban["loiNhan"] = "Đã nạp ảnh chụp xong"
                    ban["ketQua"] = tin
                    print(f"[NAP RIS {ten_ca}] Xong ({tin.get('giay', '?')}s) UID={uid}", flush=True)
                elif tin.get("loi"):
                    ban["xong"] = True
                    ban["loi"] = str(tin["loi"])
                    print(f"[NAP RIS {ten_ca}] LOI - {tin['loi']}", flush=True)
                else:
                    ban["buoc"] = tin.get("buoc", ban["buoc"])
                    ban["tyLe"] = tin.get("ty_le", ban["tyLe"])
                    ban["loiNhan"] = tin.get("loi_nhan", ban["loiNhan"])

            ma = tien.wait()
            t_err.join(timeout=2.0)
            if not ban["xong"]:
                err_tail = "".join(stderr_chunks)[-400:]
                ban["xong"] = True
                ban["loi"] = f"Tiến trình nạp ảnh dừng bất thường (mã {ma}). {err_tail}"
        except Exception as e:
            ban["xong"] = True
            ban["loi"] = f"Không chạy được tiến trình nạp ảnh: {e}"
        finally:
            ban["giay"] = round(time.time() - ban["batDau"], 1)

    threading.Thread(target=_luong_nap, daemon=True).start()
    return ban


def _xu_ly_nap_ca_ris(yc: dict, goc_url: str) -> tuple[int, dict]:
    if not NAP_CA_RIS_PY.is_file():
        return 503, {"loi": "Không tìm thấy nap_ca_ris.py trên máy chủ NeuroView."}
    tho_str = str(yc.get("tho") or "").strip()
    tho = Path(tho_str)
    if not tho_str or not tho.is_dir():
        return 400, {"loi": f"Không tìm thấy thư mục dữ liệu: {tho_str}"}
    thu_muc_tho_da_chon.add(tho)

    acc_raw = str(yc.get("accession_number") or yc.get("study_id") or int(time.time())).strip()
    acc_safe = re.sub(r"[^A-Za-z0-9_-]", "_", acc_raw)
    ten_ca = f"RIS_{acc_safe}"
    if not TEN_CA_HOP_LE.match(ten_ca):
        return 400, {"loi": f"Mã hồ sơ không hợp lệ để tạo tên ca: {ten_ca}"}

    ma = f"nap_{int(time.time() * 1000)}"
    luot_nap[ma] = _bat_dau_nap_ca_ris(
        {
            "tho": str(tho),
            "ten_ca": ten_ca,
            "study_id": yc.get("study_id"),
            "accession_number": acc_raw,
            "patient_code": str(yc.get("patient_code") or "").strip() or acc_raw,
            "patient_name": str(yc.get("patient_name") or "").strip() or ten_ca,
            "study_description": str(yc.get("study_description") or "Chụp MRI sọ não").strip(),
            "chon": _loc_chon(yc.get("chon")),
        },
        goc_url,
    )
    return 202, {"ma": ma, "tenCa": ten_ca}


DOAN_JS_TIEM = """
<script>
(function() {
  if (window.__neuroviewFolderPickerInstalled) return;
  window.__neuroviewFolderPickerInstalled = true;
  const origFetch = window.fetch.bind(window);

  function chonThuMucTrenWeb() {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.75);z-index:999999;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;color:#e2e8f0;';
      const box = document.createElement('div');
      box.style.cssText = 'background:#0f172a;border:1px solid #334155;border-radius:10px;width:720px;max-width:95vw;max-height:85vh;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(0,0,0,0.6);overflow:hidden;';
      box.innerHTML = `
        <div style="padding:14px 18px;border-bottom:1px solid #1e293b;display:flex;justify-content:space-between;align-items:center;background:#1e293b;">
          <div style="font-weight:700;font-size:16px;color:#38bdf8;">Chọn thư mục ca chụp (DICOM hoặc BraTS NIfTI)</div>
          <button id="nv-close" style="background:none;border:none;color:#94a3b8;font-size:20px;cursor:pointer;">&times;</button>
        </div>
        <div style="padding:12px 18px;border-bottom:1px solid #1e293b;display:flex;flex-direction:column;gap:8px;">
          <div id="nv-shortcuts" style="display:flex;flex-wrap:wrap;gap:6px;"></div>
          <div style="display:flex;gap:8px;">
            <button id="nv-up" style="padding:6px 12px;background:#334155;border:1px solid #475569;color:#f8fafc;border-radius:6px;cursor:pointer;" title="Lên thư mục cha">⬆ Lên</button>
            <input id="nv-path" type="text" placeholder="Nhập hoặc dán đường dẫn thư mục ca chụp..." style="flex:1;padding:7px 10px;background:#020617;border:1px solid #475569;color:#f8fafc;border-radius:6px;font-size:13px;" />
            <button id="nv-go" style="padding:6px 12px;background:#334155;border:1px solid #475569;color:#f8fafc;border-radius:6px;cursor:pointer;">Mở</button>
          </div>
          <input id="nv-filter" type="text" placeholder="🔍 Lọc nhanh tên thư mục con (ví dụ: 00005, 01748)..." style="padding:6px 10px;background:#020617;border:1px solid #334155;color:#cbd5e1;border-radius:6px;font-size:13px;" />
        </div>
        <div id="nv-list" style="flex:1;overflow-y:auto;padding:10px 18px;min-height:260px;max-height:420px;display:flex;flex-direction:column;gap:4px;"></div>
        <div style="padding:12px 18px;border-top:1px solid #1e293b;background:#1e293b;display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <div id="nv-selected-info" style="font-size:12px;color:#94a3b8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;">Bấm 1 lần để chọn ca, bấm đúp để mở thư mục con</div>
          <div style="display:flex;gap:8px;">
            <button id="nv-cancel" style="padding:8px 16px;background:#334155;border:none;color:#f8fafc;border-radius:6px;cursor:pointer;font-weight:600;">Huỷ</button>
            <button id="nv-ok" style="padding:8px 18px;background:#0284c7;border:none;color:#ffffff;border-radius:6px;cursor:pointer;font-weight:600;">Chọn thư mục này</button>
          </div>
        </div>
      `;
      overlay.appendChild(box);
      document.body.appendChild(overlay);

      const pathInput = box.querySelector('#nv-path');
      const filterInput = box.querySelector('#nv-filter');
      const listEl = box.querySelector('#nv-list');
      const shortcutsEl = box.querySelector('#nv-shortcuts');
      const infoEl = box.querySelector('#nv-selected-info');
      let currentParent = '';
      let currentFolders = [];
      let selectedPath = '';

      function renderList() {
        const kw = filterInput.value.trim().toLowerCase();
        const items = kw ? currentFolders.filter(f => f.ten.toLowerCase().includes(kw)) : currentFolders;
        listEl.innerHTML = '';
        if (!items.length) {
          listEl.innerHTML = '<div style="color:#64748b;padding:12px;font-size:13px;">(Không có thư mục con khớp — bấm "Chọn thư mục này" để dùng thư mục hiện tại)</div>';
          return;
        }
        items.forEach(f => {
          const row = document.createElement('div');
          const active = selectedPath === f.duong_dan;
          row.style.cssText = 'padding:7px 10px;border-radius:6px;cursor:pointer;display:flex;justify-content:space-between;align-items:center;font-size:13px;border:1px solid ' + (active ? '#0284c7' : 'transparent') + ';background:' + (active ? '#0c4a6e' : '#1e293b44') + ';';
          row.innerHTML = '<span>📁 ' + f.ten + '</span><span style="font-size:11px;color:#94a3b8;">Nháy đúp để mở</span>';
          row.onclick = () => {
            selectedPath = f.duong_dan;
            pathInput.value = f.duong_dan;
            infoEl.textContent = 'Đang chọn: ' + f.ten;
            renderList();
          };
          row.ondblclick = () => loadDir(f.duong_dan);
          listEl.appendChild(row);
        });
      }

      async function loadDir(p) {
        try {
          const r = await origFetch('/api/ai/duyet-thu-muc?path=' + encodeURIComponent(p || ''));
          const d = await r.json();
          if (d.goi_y && !shortcutsEl.children.length) {
            d.goi_y.forEach(g => {
              const b = document.createElement('button');
              b.textContent = '⚡ ' + g.nhan;
              b.style.cssText = 'padding:4px 10px;background:#1e293b;border:1px solid #38bdf866;color:#7dd3fc;border-radius:999px;font-size:12px;cursor:pointer;';
              b.onclick = () => loadDir(g.duong_dan);
              shortcutsEl.appendChild(b);
            });
          }
          if (d.loi) {
            infoEl.textContent = '⚠️ ' + d.loi;
            return;
          }
          pathInput.value = d.hien_tai;
          selectedPath = d.hien_tai;
          currentParent = d.cha || '';
          currentFolders = d.thu_muc_con || [];
          filterInput.value = '';
          infoEl.textContent = 'Đang mở: ' + d.hien_tai + ' (' + currentFolders.length + ' thư mục con)';
          renderList();
        } catch (e) {
          infoEl.textContent = 'Lỗi tải thư mục: ' + e;
        }
      }

      filterInput.oninput = renderList;
      box.querySelector('#nv-up').onclick = () => { if (currentParent) loadDir(currentParent); };
      box.querySelector('#nv-go').onclick = () => loadDir(pathInput.value.trim());
      pathInput.onkeydown = (e) => { if (e.key === 'Enter') loadDir(pathInput.value.trim()); };

      function close(val) {
        overlay.remove();
        resolve(val);
      }
      box.querySelector('#nv-close').onclick = () => close('');
      box.querySelector('#nv-cancel').onclick = () => close('');
      box.querySelector('#nv-ok').onclick = () => close(pathInput.value.trim() || selectedPath);

      loadDir('');
    });
  }

  window.fetch = async function(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.endsWith('/api/ai/chon-thu-muc') && (!init || !init.body)) {
      const chon = await chonThuMucTrenWeb();
      if (!chon) {
        return new Response(JSON.stringify({ huy: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return origFetch(input, {
        ...(init || {}),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tho: chon })
      });
    }
    return origFetch(input, init);
  };

  function moDanhSachCaDaXuLy() {
    if (document.getElementById('nv-case-modal')) return;
    const overlay = document.createElement('div');
    overlay.id = 'nv-case-modal';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.72);z-index:999999;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;color:#e2e8f0;';
    const box = document.createElement('div');
    box.style.cssText = 'background:#0f172a;border:1px solid #334155;border-radius:10px;width:540px;max-width:92vw;max-height:80vh;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(0,0,0,0.65);overflow:hidden;';
    box.innerHTML = `
      <div style="padding:12px 16px;border-bottom:1px solid #1e293b;display:flex;justify-content:space-between;align-items:center;background:#1e293b;">
        <div style="font-weight:700;font-size:15px;color:#38bdf8;">📂 Danh sách ca đã xử lý</div>
        <button id="nv-cases-close" style="background:none;border:none;color:#94a3b8;font-size:20px;cursor:pointer;line-height:1;">&times;</button>
      </div>
      <div id="nv-cases-list" style="flex:1;overflow-y:auto;padding:12px 16px;display:flex;flex-direction:column;gap:8px;min-height:140px;">
        <div style="color:#94a3b8;font-size:13px;">Đang tải danh sách ca...</div>
      </div>
      <div style="padding:10px 16px;border-top:1px solid #1e293b;background:#1e293b;display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:12px;color:#94a3b8;">Bấm vào một ca để mở trên giao diện xem ảnh</span>
        <button id="nv-cases-cancel" style="padding:6px 14px;background:#334155;border:none;color:#f8fafc;border-radius:6px;cursor:pointer;font-size:13px;">Đóng</button>
      </div>
    `;
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    function dongModal() {
      overlay.remove();
      window.removeEventListener('keydown', onEsc);
    }
    function onEsc(e) {
      if (e.key === 'Escape') dongModal();
    }
    window.addEventListener('keydown', onEsc);
    overlay.onclick = (e) => { if (e.target === overlay) dongModal(); };
    box.querySelector('#nv-cases-close').onclick = dongModal;
    box.querySelector('#nv-cases-cancel').onclick = dongModal;

    const urlParam = new URLSearchParams(window.location.search).get('url') || '';
    const caHienTai = (urlParam.split('/').pop() || '').replace(/\\.json$/i, '');
    const listEl = box.querySelector('#nv-cases-list');

    origFetch('/api/ai/danh-sach-ca')
      .then(r => r.json())
      .then(d => {
        const ds = d.danh_sach || [];
        listEl.innerHTML = '';
        if (!ds.length) {
          listEl.innerHTML = '<div style="color:#94a3b8;font-size:13px;">Chưa có ca nào.</div>';
          return;
        }
        ds.forEach(item => {
          const isCurrent = item.ten === caHienTai;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.style.cssText = 'width:100%;text-align:left;padding:10px 12px;border-radius:8px;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13px;color:#f8fafc;border:1px solid ' + (isCurrent ? '#38bdf8' : '#334155') + ';background:' + (isCurrent ? '#0c4a6e' : '#1e293b') + ';';

          const left = document.createElement('span');
          left.style.fontWeight = '600';
          left.textContent = item.ten + (isCurrent ? ' (đang mở)' : '');

          const badges = document.createElement('span');
          badges.style.cssText = 'display:flex;gap:6px;flex-shrink:0;';
          if (item.co_seg_ai) {
            const b = document.createElement('span');
            b.textContent = 'AI';
            b.style.cssText = 'padding:2px 7px;border-radius:999px;font-size:11px;font-weight:700;background:#0284c7;color:#fff;';
            badges.appendChild(b);
          }
          if (item.co_seg_mau) {
            const b = document.createElement('span');
            b.textContent = 'Mẫu';
            b.style.cssText = 'padding:2px 7px;border-radius:999px;font-size:11px;font-weight:700;background:#15803d;color:#fff;';
            badges.appendChild(b);
          }

          btn.appendChild(left);
          btn.appendChild(badges);
          btn.onclick = () => {
            const target = window.location.origin + '/segmentation/dicomjson?url=' + encodeURIComponent(window.location.origin + '/du_lieu/' + item.ten + '.json');
            window.location.href = target;
          };
          listEl.appendChild(btn);
        });
      })
      .catch(err => {
        listEl.innerHTML = '<div style="color:#f87171;font-size:13px;">Lỗi tải danh sách ca: ' + String(err) + '</div>';
      });
  }

  function caiNutDoiCa() {
    if (document.getElementById('nv-case-switcher-btn') || !document.body) return;
    const btn = document.createElement('button');
    btn.id = 'nv-case-switcher-btn';
    btn.type = 'button';
    btn.textContent = '📂 Ca đã xử lý';
    btn.title = 'Chuyển nhanh giữa các ca đã xử lý';
    btn.style.cssText = 'position:fixed;bottom:10px;right:12px;z-index:99990;padding:6px 12px;background:#0f172a;border:1px solid #38bdf888;color:#e2e8f0;border-radius:999px;font-size:12px;font-weight:600;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,0.45);font-family:system-ui,sans-serif;opacity:0.9;';
    btn.onmouseenter = () => { btn.style.opacity = '1'; btn.style.borderColor = '#38bdf8'; };
    btn.onmouseleave = () => { btn.style.opacity = '0.9'; btn.style.borderColor = '#38bdf888'; };
    btn.onclick = moDanhSachCaDaXuLy;
    document.body.appendChild(btn);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', caiNutDoiCa);
  } else {
    caiNutDoiCa();
  }
})();
</script>
"""


def _tao_html_trang_chinh(tep: Path) -> str:
    html = tep.read_text(encoding="utf-8")
    if "</body>" in html:
        return html.replace("</body>", DOAN_JS_TIEM + "</body>")
    return html + DOAN_JS_TIEM


def tao_ung_dung_asgi(goc_url: str, ckpt_path: Path):
    """Ứng dụng Starlette ASGI chạy trên Uvicorn: HTTP/1.1 keep-alive và Range 206 ổn định."""
    from starlette.applications import Starlette
    from starlette.middleware import Middleware
    from starlette.middleware.base import BaseHTTPMiddleware
    from starlette.middleware.cors import CORSMiddleware
    from starlette.requests import Request
    from starlette.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse, Response
    from starlette.routing import Route

    class ChiChoPhepTailscaleMiddleware(BaseHTTPMiddleware):
        async def dispatch(self, request: Request, call_next):
            client_ip = request.client.host if request.client else ""
            if not _ip_duoc_phep(client_ip):
                return Response(
                    "Forbidden: chi cho phep truy cap trong localhost va mang ao Tailscale noi bo.",
                    status_code=403,
                )
            return await call_next(request)

    async def app_config_js(request: Request):
        goc_req = _goc_tu_host(request.headers.get("host"), goc_url)
        t = (GIAO_DIEN / "app-config.js").read_text(encoding="utf-8")
        return Response(
            t.replace("__ORIGIN__", goc_req),
            media_type="text/javascript; charset=utf-8",
            headers={"Cache-Control": "no-store"},
        )

    async def ai_san_sang(_request: Request):
        pc = _thong_tin_phan_cung()
        return JSONResponse(
            {
                "sanSang": CHAY_AI_PY.is_file() and ckpt_path.is_file(),
                "dangChay": dang_chay_ai,
                "thietBi": pc["thietBi"],
                "tenThietBi": pc["tenThietBi"],
                "vramGb": pc["vramGb"],
            },
            headers={"Cache-Control": "no-store"},
        )

    async def mo_ca(request: Request):
        goc_req = _goc_tu_host(request.headers.get("host"), goc_url)
        uid = (request.query_params.get("uid") or "").strip()
        dich = _giai_ma_mo_ca(uid, goc_req)
        return RedirectResponse(dich, status_code=302, headers={"Cache-Control": "no-store"})

    async def danh_sach_ca(_request: Request):
        return JSONResponse({"danh_sach": _liet_ke_danh_sach_ca()}, headers={"Cache-Control": "no-store"})

    async def duyet_thu_muc(request: Request):
        raw_p = (request.query_params.get("path") or "").strip()
        ma, noi = await asyncio.to_thread(_duyet_thu_muc, raw_p)
        return JSONResponse(noi, status_code=ma, headers={"Cache-Control": "no-store"})

    async def chon_thu_muc(request: Request):
        try:
            body = await request.json()
            tho_str = str((body or {}).get("tho") or "")
        except Exception:
            tho_str = ""
        ma, noi = await asyncio.to_thread(_xu_ly_chon_thu_muc, tho_str)
        return JSONResponse(noi, status_code=ma, headers={"Cache-Control": "no-store"})

    async def nap_ca_post(request: Request):
        try:
            yc = await request.json()
        except Exception:
            return JSONResponse({"loi": "Nội dung JSON gửi lên không đọc được."}, status_code=400)
        if not isinstance(yc, dict):
            return JSONResponse({"loi": "Dữ liệu yêu cầu nạp ảnh không hợp lệ."}, status_code=400)
        goc_req = _goc_tu_host(request.headers.get("host"), goc_url)
        ma, noi = _xu_ly_nap_ca_ris(yc, goc_req)
        return JSONResponse(noi, status_code=ma, headers={"Cache-Control": "no-store"})

    async def nap_ca_get(request: Request):
        ma_nap = request.path_params["ma"]
        ban = luot_nap.get(ma_nap)
        if not ban:
            return JSONResponse({"loi": "Không tìm thấy lượt nạp ảnh này"}, status_code=404)
        return JSONResponse(ban, headers={"Cache-Control": "no-store"})

    async def chay_ai_post(request: Request):
        try:
            yc = await request.json()
        except Exception:
            return JSONResponse({"loi": "Nội dung gửi lên không đọc được"}, status_code=400)
        if not isinstance(yc, dict):
            return JSONResponse({"loi": "Dữ liệu gửi lên không hợp lệ"}, status_code=400)
        ma, noi = _xu_ly_chay_ai(yc, ckpt_path)
        return JSONResponse(noi, status_code=ma, headers={"Cache-Control": "no-store"})

    async def chay_ai_get(request: Request):
        ma_ai = request.path_params["ma"]
        ban = luot_ai.get(ma_ai)
        if not ban:
            return JSONResponse({"loi": "Không có lượt chạy này"}, status_code=404)
        return JSONResponse(ban, headers={"Cache-Control": "no-store"})

    async def serve_du_lieu(request: Request):
        rel = unquote(request.path_params["rest"])
        tep = _tim_tep_du_lieu(rel)
        if tep is None:
            return Response("Not Found", status_code=404)
        if tep.suffix.lower() == ".json":
            goc_req = _goc_tu_host(request.headers.get("host"), goc_url)
            t = tep.read_text(encoding="utf-8").replace("__ORIGIN__", goc_req)
            return Response(
                t,
                media_type="application/json; charset=utf-8",
                headers={"Cache-Control": "no-store"},
            )
        kieu = KIEU_TEP.get(tep.suffix.lower(), "application/octet-stream")
        return FileResponse(tep, media_type=kieu)

    async def serve_spa(request: Request):
        rest = unquote(request.path_params.get("rest") or "").lstrip("/")
        if not rest or rest == "index.html":
            return HTMLResponse(
                _tao_html_trang_chinh(GIAO_DIEN / "index.html"),
                headers={"Cache-Control": "no-store"},
            )
        tep = GIAO_DIEN / rest
        if _trong_thu_muc(GIAO_DIEN, tep) and tep.is_file():
            kieu = KIEU_TEP.get(tep.suffix.lower(), "application/octet-stream")
            return FileResponse(tep, media_type=kieu)
        if not Path(rest).suffix:
            return HTMLResponse(
                _tao_html_trang_chinh(GIAO_DIEN / "index.html"),
                headers={"Cache-Control": "no-store"},
            )
        return Response("Not Found", status_code=404)

    routes = [
        Route("/app-config.js", app_config_js, methods=["GET"]),
        Route("/api/ai-san-sang", ai_san_sang, methods=["GET"]),
        Route("/mo-ca", mo_ca, methods=["GET"]),
        Route("/api/ris/nap-ca", nap_ca_post, methods=["POST"]),
        Route("/api/ris/nap-ca/{ma:str}", nap_ca_get, methods=["GET"]),
        Route("/api/ai/danh-sach-ca", danh_sach_ca, methods=["GET"]),
        Route("/api/ai/duyet-thu-muc", duyet_thu_muc, methods=["GET"]),
        Route("/api/ai/chon-thu-muc", chon_thu_muc, methods=["POST"]),
        Route("/api/ai", chay_ai_post, methods=["POST"]),
        Route("/api/ai/{ma:str}", chay_ai_get, methods=["GET"]),
        Route("/du_lieu/{rest:path}", serve_du_lieu, methods=["GET"]),
        Route("/", serve_spa, methods=["GET"]),
        Route("/{rest:path}", serve_spa, methods=["GET"]),
    ]

    middleware = [
        Middleware(ChiChoPhepTailscaleMiddleware),
        Middleware(
            CORSMiddleware,
            allow_origin_regex=CORS_ORIGIN_HOP_LE.pattern,
            allow_methods=["GET", "POST", "OPTIONS"],
            allow_headers=["Content-Type", "Authorization"],
        ),
    ]
    return Starlette(routes=routes, middleware=middleware)


class Xu(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    goc = ""
    ckpt = MODEL_MAC_DINH

    def log_message(self, *a):
        pass

    def _cors_headers(self) -> dict[str, str]:
        origin = self.headers.get("Origin") or ""
        if origin and CORS_ORIGIN_HOP_LE.match(origin):
            return {
                "Access-Control-Allow-Origin": origin,
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type, Authorization",
                "Vary": "Origin",
            }
        return {}

    def _kiem_tra_ip_noi_bo(self) -> bool:
        client_ip = self.client_address[0] if self.client_address else ""
        if _ip_duoc_phep(client_ip):
            return True
        self._gui(
            b"Forbidden: chi cho phep truy cap trong localhost va mang ao Tailscale noi bo.",
            "text/plain; charset=utf-8",
            403,
        )
        return False

    def do_OPTIONS(self):
        if not self._kiem_tra_ip_noi_bo():
            return
        self.send_response(204)
        for k, v in self._cors_headers().items():
            self.send_header(k, v)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _gui(self, du_lieu: bytes, kieu: str, ma: int = 200, them: dict | None = None):
        self.send_response(ma)
        self.send_header("Content-Type", kieu)
        self.send_header("Content-Length", str(len(du_lieu)))
        self.send_header("Accept-Ranges", "bytes")
        headers = {**self._cors_headers(), **(them or {})}
        for k, v in headers.items():
            self.send_header(k, v)
        self.end_headers()
        try:
            self.wfile.write(du_lieu)
            self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def _gui_json(self, ma: int, noi_dung: dict):
        du_lieu = json.dumps(noi_dung, ensure_ascii=False).encode("utf-8")
        self._gui(du_lieu, "application/json; charset=utf-8", ma, {"Cache-Control": "no-store"})

    def _gui_tep(self, tep: Path) -> bool:
        if not tep.is_file():
            return False
        kieu = KIEU_TEP.get(tep.suffix.lower(), "application/octet-stream")
        kich_thuoc = tep.stat().st_size
        range_hdr = self.headers.get("Range")
        if range_hdr:
            m = re.match(r"bytes=(\d*)-(\d*)", range_hdr)
            if m:
                dau = int(m.group(1)) if m.group(1) else 0
                cuoi = int(m.group(2)) if m.group(2) else kich_thuoc - 1
                cuoi = min(cuoi, kich_thuoc - 1)
                if dau <= cuoi:
                    with open(tep, "rb") as f:
                        f.seek(dau)
                        doan = f.read(cuoi - dau + 1)
                    self._gui(
                        doan,
                        kieu,
                        206,
                        {"Content-Range": f"bytes {dau}-{cuoi}/{kich_thuoc}"},
                    )
                    return True
        self.send_response(200)
        self.send_header("Content-Type", kieu)
        self.send_header("Content-Length", str(kich_thuoc))
        self.send_header("Accept-Ranges", "bytes")
        for k, v in self._cors_headers().items():
            self.send_header(k, v)
        self.end_headers()
        try:
            with open(tep, "rb") as f:
                shutil.copyfileobj(f, self.wfile, length=262144)
            self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass
        return True

    def do_GET(self):
        if not self._kiem_tra_ip_noi_bo():
            return
        duong = unquote(urlparse(self.path).path)
        goc_req = _goc_tu_host(self.headers.get("Host"), self.goc)

        if duong == "/app-config.js":
            t = (GIAO_DIEN / "app-config.js").read_text(encoding="utf-8")
            self._gui(t.replace("__ORIGIN__", goc_req).encode("utf-8"),
                      "text/javascript; charset=utf-8", 200, {"Cache-Control": "no-store"})
            return

        if duong == "/api/ai-san-sang":
            pc = _thong_tin_phan_cung()
            self._gui_json(200, {
                "sanSang": CHAY_AI_PY.is_file() and self.ckpt.is_file(),
                "dangChay": dang_chay_ai,
                "thietBi": pc["thietBi"],
                "tenThietBi": pc["tenThietBi"],
                "vramGb": pc["vramGb"],
            })
            return

        if duong == "/mo-ca":
            qs = parse_qs(urlparse(self.path).query)
            uid = (qs.get("uid") or [""])[0].strip()
            dich = _giai_ma_mo_ca(uid, goc_req)
            self.send_response(302)
            self.send_header("Location", dich)
            self.send_header("Cache-Control", "no-store")
            for k, v in self._cors_headers().items():
                self.send_header(k, v)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return

        m_nap = re.match(r"^/api/ris/nap-ca/([A-Za-z0-9_-]+)$", duong)
        if m_nap:
            ban = luot_nap.get(m_nap.group(1))
            if not ban:
                self._gui_json(404, {"loi": "Không tìm thấy lượt nạp ảnh này"})
                return
            self._gui_json(200, ban)
            return

        if duong == "/api/ai/danh-sach-ca":
            self._gui_json(200, {"danh_sach": _liet_ke_danh_sach_ca()})
            return

        if duong == "/api/ai/duyet-thu-muc":
            qs = parse_qs(urlparse(self.path).query)
            raw_p = (qs.get("path") or [""])[0].strip()
            ma, noi = _duyet_thu_muc(raw_p)
            self._gui_json(ma, noi)
            return

        m_ai = re.match(r"^/api/ai/([A-Za-z0-9_-]+)$", duong)
        if m_ai:
            ban = luot_ai.get(m_ai.group(1))
            if not ban:
                self._gui_json(404, {"loi": "Không có lượt chạy này"})
                return
            self._gui_json(200, ban)
            return

        if duong.startswith("/du_lieu/"):
            tep = _tim_tep_du_lieu(duong[len("/du_lieu/"):])
            if tep is None:
                self.send_error(404)
                return
            if tep.suffix.lower() == ".json":
                t = tep.read_text(encoding="utf-8").replace("__ORIGIN__", goc_req)
                self._gui(t.encode("utf-8"), "application/json; charset=utf-8",
                          200, {"Cache-Control": "no-store"})
                return
            if not self._gui_tep(tep):
                self.send_error(404)
            return

        tep = GIAO_DIEN / (duong.lstrip("/") or "index.html")
        if tep.name == "index.html" and tep.is_file():
            self._gui(_tao_html_trang_chinh(tep).encode("utf-8"),
                      "text/html; charset=utf-8", 200, {"Cache-Control": "no-store"})
            return
        if _trong_thu_muc(GIAO_DIEN, tep) and self._gui_tep(tep):
            return

        if not Path(duong).suffix:
            self._gui(_tao_html_trang_chinh(GIAO_DIEN / "index.html").encode("utf-8"),
                      "text/html; charset=utf-8", 200, {"Cache-Control": "no-store"})
            return
        self.send_error(404)

    def do_POST(self):
        if not self._kiem_tra_ip_noi_bo():
            return
        duong = unquote(urlparse(self.path).path)
        goc_req = _goc_tu_host(self.headers.get("Host"), self.goc)
        do_dai = int(self.headers.get("Content-Length", "0"))
        if do_dai > 16384:
            self._gui_json(400, {"loi": "Dữ liệu gửi lên quá lớn"})
            return
        than = self.rfile.read(do_dai).decode("utf-8", errors="replace") if do_dai > 0 else "{}"

        if duong == "/api/ai/chon-thu-muc":
            tho_str = ""
            if than:
                try:
                    tho_str = str(json.loads(than).get("tho") or "")
                except Exception:
                    tho_str = ""
            ma, noi = _xu_ly_chon_thu_muc(tho_str)
            self._gui_json(ma, noi)
            return

        if duong == "/api/ris/nap-ca":
            try:
                yc = json.loads(than or "{}")
            except Exception:
                self._gui_json(400, {"loi": "Nội dung JSON gửi lên không đọc được."})
                return
            ma, noi = _xu_ly_nap_ca_ris(yc, goc_req)
            self._gui_json(ma, noi)
            return

        if duong == "/api/ai":
            try:
                yc = json.loads(than or "{}")
            except Exception:
                self._gui_json(400, {"loi": "Nội dung gửi lên không đọc được"})
                return
            ma, noi = _xu_ly_chay_ai(yc, self.ckpt)
            self._gui_json(ma, noi)
            return

        self._gui_json(404, {"loi": "Không có đường dẫn này"})


class MayChu(socketserver.ThreadingTCPServer):
    daemon_threads = True
    allow_reuse_address = os.name != "nt"

    def server_bind(self):
        if os.name == "nt" and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dia-chi", default="127.0.0.1", help="dia chi bind (127.0.0.1 hoac 0.0.0.0 cho mang ao Tailscale)")
    ap.add_argument("--cong", type=int, default=8899)
    ap.add_argument("--du-lieu", default="", help="thu muc du lieu ghi rieng")
    ap.add_argument("--ckpt", default="", help="duong dan file model .pt")
    args = ap.parse_args()

    global DU_LIEU, DU_LIEU_GHI
    if args.du_lieu:
        DU_LIEU_GHI = Path(args.du_lieu)
        DU_LIEU_GHI.mkdir(parents=True, exist_ok=True)
        DU_LIEU = DU_LIEU_GHI
    if args.ckpt:
        Xu.ckpt = Path(args.ckpt)

    if not (GIAO_DIEN / "index.html").exists():
        raise SystemExit("chua co giao_dien/ — chay desktop/chuan_bi.py truoc")

    Xu.goc = f"http://127.0.0.1:{args.cong}"
    pc = _thong_tin_phan_cung()
    pham_vi = "localhost + Tailscale (100.64.0.0/10)" if args.dia_chi == "0.0.0.0" else args.dia_chi

    try:
        import uvicorn
        app = tao_ung_dung_asgi(Xu.goc, Xu.ckpt)
        print(f"Dang phuc vu web AI noi bo tai http://{args.dia_chi}:{args.cong} (ASGI Uvicorn HTTP/1.1)", flush=True)
        print(f"  Pham vi IP  : {pham_vi}", flush=True)
        print(f"  Giao dien   : {GIAO_DIEN}", flush=True)
        print(f"  Du lieu ghi : {DU_LIEU_GHI}", flush=True)
        print(f"  Du lieu goc : {DU_LIEU_GOC}", flush=True)
        print(f"  Model AI    : {Xu.ckpt}", flush=True)
        print(f"  Phan cung   : {pc['thietBi'].upper()} — {pc['tenThietBi']}", flush=True)
        uvicorn.run(app, host=args.dia_chi, port=args.cong, log_level="warning")
        return 0
    except ImportError:
        pass

    with MayChu((args.dia_chi, args.cong), Xu) as may:
        print(f"Dang phuc vu web AI noi bo tai http://{args.dia_chi}:{args.cong} (stdlib HTTP/1.1)", flush=True)
        print(f"  Pham vi IP  : {pham_vi}", flush=True)
        print(f"  Giao dien   : {GIAO_DIEN}", flush=True)
        print(f"  Du lieu ghi : {DU_LIEU_GHI}", flush=True)
        print(f"  Du lieu goc : {DU_LIEU_GOC}", flush=True)
        print(f"  Model AI    : {Xu.ckpt}", flush=True)
        print(f"  Phan cung   : {pc['thietBi'].upper()} — {pc['tenThietBi']}", flush=True)
        may.serve_forever()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
