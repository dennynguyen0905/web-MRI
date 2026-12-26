"""Một lần chạy AI cho một study — doc/11-ai-design.md mục 2 (tài liệu chia 6 bước; ở đây là phần từ lấy ảnh tới ghi SEG):

  1 lấy ảnh từ PACS -> 2 chọn 4 chuỗi -> 3 tiền xử lý -> 4 suy luận (GPU) -> 5 ghi SEG vào PACS -> kết quả

Mọi lỗi được gắn `reason` theo bảng lỗi của doc/11 (KHONG_LAY_DUOC_ANH / TIEN_XU_LY_LOI / SUY_LUAN_LOI /
LUU_PACS_LOI) — bác sĩ không bao giờ thấy mã này, chỉ để log và audit.

Toàn bộ tọa độ đi qua không gian VẬT LÝ (SimpleITK), không tự tính ma trận affine như bản Electron:
chuỗi DICOM -> NIfTI (sitk; khi phải tiền xử lý thì dcm2niix) -> model (nibabel) -> mask NIfTI -> resample về lưới T1c gốc (sitk) -> SEG.
"""
from __future__ import annotations

import importlib.util
import shutil
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import nibabel as nib
import numpy as np
import pydicom
import SimpleITK as sitk

from .config import Settings
from .findings import MIN_REGION_ML, build_findings, region_stats
from .orthanc import OrthancClient, OrthancError
from .seg_writer import write_seg
from .series_select import CHUOI, SeriesInfo, select_four, thieu_thong_bao

Progress = Callable[[str, float, str], None]

# Ngưỡng để coi 4 chuỗi "đã xử lý xong" (đã đồng lưới, ~1 mm, đã tách sọ) — xem `needs_preprocess`.
ISO_RANGE_MM = (0.75, 1.3)
BRAIN_ML_RANGE = (300.0, 2200.0)       # thể tích voxel khác 0 của não đã tách sọ; đầu + sọ là > 3000 mL
ROI_SMALL = (160, 160, 128)            # đo trên GPU 4 GB (NeuroView): 2,5 GB
ROI_TRAIN = (224, 224, 144)            # bằng lúc train, ~5 GB, chính xác hơn — dùng khi VRAM >= 8 GB


class PipelineError(Exception):
    def __init__(self, reason: str, message: str):
        super().__init__(message)
        self.reason = reason


class AnalysisTimeout(Exception):
    """Quá timeout_seconds -> ai_status = TIMEOUT (tách riêng khỏi FAILED, doc/11 mục 2 bước 4)."""


# ---------------------------------------------------------------------------
# Tiện ích nhỏ
# ---------------------------------------------------------------------------
def resolve_device(setting: str) -> str:
    import torch

    if setting == "cpu":
        return "cpu"
    if torch.cuda.is_available():
        return "cuda"
    if setting == "cuda":
        # Người dùng đòi GPU mà không có -> báo lỗi rõ ràng, KHÔNG âm thầm rơi sang CPU.
        raise PipelineError("SUY_LUAN_LOI", "AI_DEVICE=cuda nhưng PyTorch không thấy GPU (cài bản torch +cuXXX).")
    return "cpu"


def pick_roi(settings: Settings, device: str) -> tuple[int, int, int]:
    if settings.roi:
        return settings.roi
    if device == "cuda":
        import torch

        gb = torch.cuda.get_device_properties(0).total_memory / 1024 ** 3
        if gb >= 8:
            return ROI_TRAIN
    return ROI_SMALL


def preprocess_available() -> bool:
    return all(importlib.util.find_spec(m) for m in ("SimpleITK", "dcm2niix", "HD_BET"))


def read_series(folder: Path) -> tuple[sitk.Image, list[Path]]:
    """Đọc một chuỗi DICOM -> (ảnh float32, danh sách tệp THEO THỨ TỰ LÁT của ảnh)."""
    reader = sitk.ImageSeriesReader()
    ids = reader.GetGDCMSeriesIDs(str(folder))
    if not ids:
        raise PipelineError("TIEN_XU_LY_LOI", f"Không đọc được chuỗi ảnh DICOM ({folder.name}).")
    names = reader.GetGDCMSeriesFileNames(str(folder), ids[0])
    reader.SetFileNames(names)
    try:
        img = reader.Execute()
    except RuntimeError as e:       # vd. nén JPEG-LS mà bản GDCM trong SimpleITK không giải được
        raise PipelineError("TIEN_XU_LY_LOI", f"Không giải mã được ảnh {folder.name}: {e}") from e
    return sitk.Cast(img, sitk.sitkFloat32), [Path(n) for n in names]


def same_grid(a: sitk.Image, b: sitk.Image) -> bool:
    return (a.GetSize() == b.GetSize()
            and np.allclose(a.GetSpacing(), b.GetSpacing(), atol=1e-3)
            and np.allclose(a.GetOrigin(), b.GetOrigin(), atol=1e-2)
            and np.allclose(a.GetDirection(), b.GetDirection(), atol=1e-4))


def looks_skull_stripped(img: sitk.Image) -> bool:
    arr = sitk.GetArrayViewFromImage(img)
    voxel_ml = float(np.prod(img.GetSpacing())) / 1000.0
    ml = float((arr != 0).sum()) * voxel_ml
    return BRAIN_ML_RANGE[0] <= ml <= BRAIN_ML_RANGE[1]


def needs_preprocess(images: dict[str, sitk.Image]) -> str | None:
    """Trả về LÝ DO cần tiền xử lý, hoặc None nếu 4 chuỗi đã sẵn sàng cho model."""
    ref = images["t1c"]
    if not all(same_grid(ref, images[m]) for m in CHUOI):
        return "bốn chuỗi chưa cùng một lưới ảnh"
    if not all(ISO_RANGE_MM[0] <= s <= ISO_RANGE_MM[1] for s in ref.GetSpacing()):
        return f"độ phân giải {tuple(round(s, 2) for s in ref.GetSpacing())} mm khác ~1 mm model được huấn luyện"
    if not looks_skull_stripped(ref):
        return "ảnh chưa được tách sọ"
    return None


# ---------------------------------------------------------------------------
# Model — nạp MỘT lần, giữ trên GPU giữa các lần chạy
# ---------------------------------------------------------------------------
class ModelCache:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._net = None
        self._key: tuple[str, str] | None = None

    def get(self, ckpt: Path, device: str):
        from neuroview.infer_brats import build_model

        with self._lock:
            key = (str(ckpt), device)
            if self._key != key:
                self._net = None
                self._net = build_model(ckpt, device)
                self._key = key
            return self._net

    def loaded(self) -> bool:
        return self._net is not None


class _DeadlineNet:
    """Bọc model để mỗi cửa sổ trượt kiểm tra hạn chót — model không tự dừng được giữa chừng."""

    def __init__(self, net, check: Callable[[], None]):
        self.net, self.check = net, check

    def __call__(self, x):
        self.check()
        return self.net(x)


# ---------------------------------------------------------------------------
# Chạy
# ---------------------------------------------------------------------------
@dataclass
class PipelineResult:
    findings: list[dict]
    measurements: dict
    seg_series_uid: str | None
    warnings: list[str]
    # Mask nhãn 0..3 trên lưới T1c gốc của PACS cho trình xem vẽ (None nếu không tạo SEG):
    # (meta, mảng uint8 [lát, hàng, cột]). Xem service._save_mask / GET .../mask.
    mask: tuple[dict, np.ndarray] | None = None


def run(study_uid: str, settings: Settings, orthanc: OrthancClient, models: ModelCache,
        progress: Progress, previous_seg_series_uid: str | None = None) -> PipelineResult:
    t0 = time.time()
    deadline = t0 + settings.timeout_seconds

    def check() -> None:
        if time.time() > deadline:
            raise AnalysisTimeout()

    def step(name: str, ratio: float, msg: str) -> None:
        check()
        progress(name, ratio, msg)

    warnings: list[str] = []
    job_dir = settings.work_dir / "jobs" / f"{study_uid}_{int(t0)}"
    try:
        job_dir.mkdir(parents=True, exist_ok=True)
        return _run(study_uid, settings, orthanc, models, step, check, job_dir, t0, warnings,
                    previous_seg_series_uid)
    finally:
        if not settings.keep_temp:           # thư mục này chứa DICOM bệnh nhân — không để lại
            shutil.rmtree(job_dir, ignore_errors=True)


def _run(study_uid, settings, orthanc, models, step, check, job_dir, t0, warnings, prev_seg) -> PipelineResult:
    import torch
    from neuroview.infer_brats import load_case, predict, to_brats_labels

    # ---- 1-2. lấy ảnh + chọn chuỗi -------------------------------------------------------
    step("lay_anh", 0.03, "Đang lấy ảnh từ PACS…")
    try:
        study_id = orthanc.find_study(study_uid)
        if study_id is None:
            raise PipelineError("KHONG_LAY_DUOC_ANH", "PACS không có ca này.")
        series = [_series_info(orthanc, s) for s in orthanc.study_series(study_id)]
    except OrthancError as e:
        raise PipelineError("KHONG_LAY_DUOC_ANH", str(e)) from e
    chon, thieu = select_four(series)
    if thieu:
        raise PipelineError("TIEN_XU_LY_LOI", thieu_thong_bao(thieu))

    raw = job_dir / "raw"
    try:
        for i, mod in enumerate(CHUOI):
            step("lay_anh", 0.05 + 0.04 * i, f"Đang tải chuỗi {mod.upper()} từ PACS…")
            orthanc.download_series(_series_dict(orthanc, chon[mod]), raw / mod)
    except OrthancError as e:
        raise PipelineError("KHONG_LAY_DUOC_ANH", str(e)) from e

    # ---- 3. tiền xử lý ------------------------------------------------------------------
    step("doc_anh", 0.22, "Đang đọc ảnh DICOM…")
    images, files = {}, {}
    for mod in CHUOI:
        images[mod], files[mod] = read_series(raw / mod)
    native_t1c, t1c_files = images["t1c"], files["t1c"]

    why = needs_preprocess(images)
    mode = settings.preprocess
    use_pre = (mode == "always") or (mode == "auto" and why is not None and preprocess_available())
    if mode == "never" and why:
        raise PipelineError("TIEN_XU_LY_LOI", f"Ca cần tiền xử lý ({why}) nhưng AI_PREPROCESS=never.")
    if why and not use_pre:
        raise PipelineError(
            "TIEN_XU_LY_LOI",
            f"Ca cần tiền xử lý ({why}). Cài requirements-preprocess.txt (SimpleITK + dcm2niix + HD-BET) để bật.")

    device = resolve_device(settings.device)
    nii_dir = job_dir / "nii"
    if use_pre:
        step("tien_xu_ly", 0.30, f"Đang tiền xử lý ({why or 'theo cấu hình'})…")
        from neuroview.tien_xu_ly import chay as tien_xu_ly_chay
        try:
            tien_xu_ly_chay(raw, nii_dir, "ca", device,
                            {m: str(raw / m) for m in CHUOI},
                            lambda b, r, m: step(b, 0.30 + 0.25 * r, m))
        except Exception as e:                      # HD-BET/dcm2niix ném nhiều loại lỗi khác nhau
            raise PipelineError("TIEN_XU_LY_LOI", f"Tiền xử lý lỗi: {type(e).__name__}: {e}") from e
    else:
        nii_dir.mkdir(parents=True, exist_ok=True)
        for mod in CHUOI:
            sitk.WriteImage(images[mod], str(nii_dir / f"ca-{mod}.nii.gz"))

    # ---- 4. suy luận trên GPU ---------------------------------------------------------------
    ckpt = settings.model_path
    if ckpt is None or not ckpt.is_file():
        raise PipelineError("SUY_LUAN_LOI", "Không thấy file trọng số model (.pt) — đặt AI_MODEL_PATH.")
    step("nap_model", 0.58, f"Đang nạp model ({device.upper()})…")
    try:
        net = models.get(ckpt, device)
        vol, affine, header = load_case(nii_dir)
        roi = pick_roi(settings, device)
        step("phan_doan", 0.65, "Đang phân đoạn khối u…")
        wrapped = _DeadlineNet(net, check)
        try:
            probs = predict(wrapped, vol, device, roi, 1, settings.overlap)
        except torch.cuda.OutOfMemoryError:
            torch.cuda.empty_cache()
            warnings.append(f"Hết VRAM với ROI {roi}, đã chạy lại với {ROI_SMALL}.")
            probs = predict(wrapped, vol, device, ROI_SMALL, 1, settings.overlap)
        seg = to_brats_labels(probs)
    except (PipelineError, AnalysisTimeout):
        raise
    except Exception as e:
        raise PipelineError("SUY_LUAN_LOI", f"{type(e).__name__}: {e}") from e
    finally:
        if device == "cuda":
            torch.cuda.empty_cache()

    zooms = tuple(float(z) for z in header.get_zooms()[:3])
    stats = region_stats(seg, probs, zooms)
    stats.update({"device": device, "gpu": torch.cuda.get_device_name(0) if device == "cuda" else None,
                  "roi": list(roi)})

    # ---- 5. ghi SEG vào PACS -------------------------------------------------------------------
    seg_sop_uid, seg_series_uid, mask_out = None, None, None
    if stats["wt_ml"] >= MIN_REGION_ML:
        step("ghi_ket_qua", 0.90, "Đang ghi kết quả vào PACS…")
        try:
            mask_nii = job_dir / "mask.nii.gz"
            img = nib.Nifti1Image(seg, affine)
            img.header.set_zooms(zooms)
            nib.save(img, str(mask_nii))
            # mask nằm trên lưới suy luận (có thể là 1 mm sau tiền xử lý) -> đưa về lưới T1c gốc của PACS
            mask = sitk.ReadImage(str(mask_nii))
            mask = sitk.Resample(mask, native_t1c, sitk.Transform(), sitk.sitkNearestNeighbor, 0, sitk.sitkUInt8)
            arr = sitk.GetArrayFromImage(mask).astype(np.uint8)           # (lát, hàng, cột)
            res = write_seg(arr, t1c_files, job_dir / "seg_ai.dcm",
                            description=f"Phân đoạn AI chạy lúc {time.strftime('%H:%M %d/%m')}",
                            model_name="SegResNetDS", model_version=settings.model_version)
            if not res["bit_aligned"]:
                warnings.append("Rows×Columns không chia hết cho 8: viewer có thể đọc lệch bit của SEG.")
            orthanc.upload_instance(res["file"])
            seg_sop_uid, seg_series_uid = res["sop_instance_uid"], res["series_instance_uid"]
            mask_out = (_mask_meta(t1c_files, arr), arr)
            if prev_seg:
                orthanc.delete_series_if_seg(prev_seg)       # thay bản SEG cũ của chính dịch vụ này
        except OrthancError as e:
            raise PipelineError("LUU_PACS_LOI", str(e)) from e
        except (ValueError, RuntimeError) as e:
            raise PipelineError("LUU_PACS_LOI", f"Không tạo được DICOM SEG: {e}") from e
    else:
        warnings.append("Model không đánh dấu vùng nghi u nào — không tạo DICOM SEG.")

    stats["seconds"] = round(time.time() - t0, 1)
    return PipelineResult(build_findings(stats, seg_sop_uid), stats, seg_series_uid, warnings, mask_out)


# ---------------------------------------------------------------------------
def _mask_meta(files: list[Path], arr: np.ndarray) -> dict:
    """Hình học từng lát để trình xem khớp mask với BẤT KỲ chuỗi nào cùng lưới (T1/T2/FLAIR đều được)."""
    heads = [pydicom.dcmread(str(f), stop_before_pixels=True) for f in files]
    return {
        "frames": int(arr.shape[0]), "rows": int(arr.shape[1]), "cols": int(arr.shape[2]),
        "positions": [[float(v) for v in h.ImagePositionPatient] for h in heads],
        "sop_instance_uids": [str(h.SOPInstanceUID) for h in heads],
        "image_orientation": [float(v) for v in heads[0].ImageOrientationPatient],
        "labels": {"1": "Hoại tử / không bắt thuốc", "2": "Phù quanh u", "3": "Bắt thuốc (ET)"},
    }


def _series_info(orthanc: OrthancClient, s: dict) -> SeriesInfo:
    tags = s.get("MainDicomTags", {})
    first = orthanc.instance_tags(s["Instances"][0]) if s.get("Instances") else {}
    try:
        thick = float(first.get("SliceThickness") or 0)
    except ValueError:
        thick = 0.0
    return SeriesInfo(orthanc_id=s["ID"], series_uid=tags.get("SeriesInstanceUID", ""),
                      desc=str(tags.get("SeriesDescription", "")), n=len(s.get("Instances", [])),
                      thick=thick, contrast_tag=bool(str(first.get("ContrastBolusAgent") or "").strip()))


def _series_dict(orthanc: OrthancClient, info: SeriesInfo) -> dict:
    return orthanc._get(f"/series/{info.orthanc_id}").json()


def check_eligibility(study_uid: str, orthanc: OrthancClient) -> dict:
    """Kiểm tra NHẸ (không tải ảnh): study có đủ 4 chuỗi không. Dùng trước khi cho bấm 'Chạy AI'."""
    study_id = orthanc.find_study(study_uid)
    if study_id is None:
        return {"eligible": False, "reason": "PACS không có ca này."}
    series = [_series_info(orthanc, s) for s in orthanc.study_series(study_id)]
    chon, thieu = select_four(series)
    if thieu:
        return {"eligible": False, "reason": thieu_thong_bao(thieu)}
    return {"eligible": True, "reason": None,
            "series": {m: chon[m].desc for m in CHUOI}}
