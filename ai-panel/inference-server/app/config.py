"""Cấu hình dịch vụ suy luận AI — đọc từ biến môi trường, KHÔNG hard-code bí mật.

Mọi biến đều có mặc định chạy được ngay trên máy dev (Orthanc ở :8042, panel ở :5174).
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]          # ai-panel/inference-server
AI_PANEL_ROOT = ROOT.parent                          # ai-panel


def _csv(value: str) -> list[str]:
    return [v.strip() for v in value.split(",") if v.strip()]


def _find_model() -> Path | None:
    """Tìm trọng số model. Thứ tự: biến AI_MODEL_PATH -> models/ -> bản sao NeuroView.

    File .pt nặng ~330 MB, KHÔNG được commit (đã chặn ở .gitignore).
    """
    env = os.environ.get("AI_MODEL_PATH")
    if env:
        return Path(env)
    for folder in (ROOT / "models", AI_PANEL_ROOT / "Bo_ma_nguon_NeuroView",
                   AI_PANEL_ROOT.parent / "Bo_ma_nguon_NeuroView"):
        hits = sorted(folder.glob("*.pt")) if folder.is_dir() else []
        if hits:
            return hits[0]
    return None


@dataclass(frozen=True)
class Settings:
    # --- mạng ---
    host: str = field(default_factory=lambda: os.environ.get("AI_HOST", "127.0.0.1"))
    port: int = field(default_factory=lambda: int(os.environ.get("AI_PORT", "8050")))
    # Orthanc chỉ được gọi từ phía server (không qua trình duyệt) nên không cần CORS proxy.
    orthanc_url: str = field(default_factory=lambda: os.environ.get("ORTHANC_URL", "http://localhost:8042").rstrip("/"))
    orthanc_user: str | None = field(default_factory=lambda: os.environ.get("ORTHANC_USER"))
    orthanc_password: str | None = field(default_factory=lambda: os.environ.get("ORTHANC_PASSWORD"))
    # Các origin trình duyệt được phép gọi dịch vụ này (AI Panel dev, OHIF của cụm local).
    allowed_origins: list[str] = field(default_factory=lambda: _csv(os.environ.get(
        "AI_ALLOWED_ORIGINS",
        "http://localhost:5174,http://127.0.0.1:5174,http://localhost:8043,http://127.0.0.1:8043")))

    # --- model / GPU ---
    model_path: Path | None = field(default_factory=_find_model)
    model_name: str = "NeuroView SegResNetDS (BraTS 2023)"
    model_version: str = "1.2.1"
    # auto = cuda nếu có, không thì cpu. "cuda" = bắt buộc GPU, không có thì báo lỗi (không âm thầm rơi CPU).
    device: str = field(default_factory=lambda: os.environ.get("AI_DEVICE", "auto").lower())
    # Cửa sổ trượt. Rỗng = tự chọn theo VRAM (xem pipeline.pick_roi).
    roi: tuple[int, int, int] | None = field(default_factory=lambda: (
        tuple(int(x) for x in os.environ["AI_ROI"].split(",")) if os.environ.get("AI_ROI") else None))  # type: ignore[arg-type]
    overlap: float = field(default_factory=lambda: float(os.environ.get("AI_OVERLAP", "0.5")))
    # Quá ngưỡng này -> ai_status = TIMEOUT (doc/11 mục 2 bước 4 đề xuất 5 phút/study).
    timeout_seconds: int = field(default_factory=lambda: int(os.environ.get("AI_TIMEOUT_SECONDS", "300")))

    # --- tiền xử lý ---
    # auto: ca nào cần (chưa đồng lưới, chưa tách sọ...) thì chạy 5 bước tiền xử lý của NeuroView nếu cài đủ thư viện
    #       (requirements-preprocess.txt), thiếu thư viện thì báo lỗi; ca đã sẵn sàng thì bỏ qua.  always / never: ép.
    preprocess: str = field(default_factory=lambda: os.environ.get("AI_PREPROCESS", "auto").lower())

    # --- lưu trữ ---
    work_dir: Path = field(default_factory=lambda: Path(os.environ.get("AI_WORK_DIR", str(ROOT / "work"))))
    # Đặt 1 để giữ thư mục tạm (CHỨA DICOM bệnh nhân!) phục vụ gỡ lỗi. Mặc định xóa sau mỗi lần chạy.
    keep_temp: bool = field(default_factory=lambda: os.environ.get("AI_KEEP_TEMP") == "1")


def get_settings() -> Settings:
    return Settings()
