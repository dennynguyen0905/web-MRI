"""Cau hinh dich vu suy luan AI — doc tu bien moi truong, KHONG hard-code bi mat.

Moi bien deu co mac dinh chay duoc ngay tren may dev (Orthanc o :8042, panel o :5174).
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
    """Tim trong so model. Thu tu: bien AI_MODEL_PATH -> models/ -> ban sao NeuroView.

    File .pt nang ~330 MB, KHONG duoc commit (da chan o .gitignore).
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
    # --- mang ---
    host: str = field(default_factory=lambda: os.environ.get("AI_HOST", "127.0.0.1"))
    port: int = field(default_factory=lambda: int(os.environ.get("AI_PORT", "8050")))
    # Orthanc chi duoc goi tu phia server (khong qua trinh duyet) nen khong can CORS proxy.
    orthanc_url: str = field(default_factory=lambda: os.environ.get("ORTHANC_URL", "http://localhost:8042").rstrip("/"))
    orthanc_user: str | None = field(default_factory=lambda: os.environ.get("ORTHANC_USER"))
    orthanc_password: str | None = field(default_factory=lambda: os.environ.get("ORTHANC_PASSWORD"))
    # Cac origin trinh duyet duoc phep goi dich vu nay (AI Panel dev, OHIF cua cum local).
    allowed_origins: list[str] = field(default_factory=lambda: _csv(os.environ.get(
        "AI_ALLOWED_ORIGINS",
        "http://localhost:5174,http://127.0.0.1:5174,http://localhost:8043,http://127.0.0.1:8043")))

    # --- model / GPU ---
    model_path: Path | None = field(default_factory=_find_model)
    model_name: str = "NeuroView SegResNetDS (BraTS 2023)"
    model_version: str = "1.2.1"
    # auto = cuda neu co, khong thi cpu. "cuda" = bat buoc GPU, khong co thi bao loi (khong am tham roi CPU).
    device: str = field(default_factory=lambda: os.environ.get("AI_DEVICE", "auto").lower())
    # Cua so truot. Rong = tu chon theo VRAM (xem pipeline.pick_roi).
    roi: tuple[int, int, int] | None = field(default_factory=lambda: (
        tuple(int(x) for x in os.environ["AI_ROI"].split(",")) if os.environ.get("AI_ROI") else None))  # type: ignore[arg-type]
    overlap: float = field(default_factory=lambda: float(os.environ.get("AI_OVERLAP", "0.5")))
    # Qua ngung nay -> ai_status = TIMEOUT (doc/11 muc 2 buoc 4 de xuat 5 phut/study).
    timeout_seconds: int = field(default_factory=lambda: int(os.environ.get("AI_TIMEOUT_SECONDS", "300")))

    # --- tien xu ly ---
    # auto: chay 5 buoc tien xu ly cua NeuroView neu cai du thu vien (requirements-preprocess.txt),
    #       khong thi chi nhan ca da dong luoi + da tach so.  always / never: ep.
    preprocess: str = field(default_factory=lambda: os.environ.get("AI_PREPROCESS", "auto").lower())

    # --- luu tru ---
    work_dir: Path = field(default_factory=lambda: Path(os.environ.get("AI_WORK_DIR", str(ROOT / "work"))))
    # Dat 1 de giu thu muc tam (CHUA DICOM benh nhan!) phuc vu go loi. Mac dinh xoa sau moi lan chay.
    keep_temp: bool = field(default_factory=lambda: os.environ.get("AI_KEEP_TEMP") == "1")


def get_settings() -> Settings:
    return Settings()
