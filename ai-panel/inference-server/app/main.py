"""Dịch vụ suy luận AI cục bộ (FastAPI) — "AI Backend" của doc/11-ai-design.md mục 1.1, phiên bản chạy trên GPU máy.

Chạy:   .\run.ps1        (hoặc:  python -m app)
Mặc định chỉ nghe 127.0.0.1:8050 — KHÔNG mở thẳng ra mạng (dịch vụ không có đăng nhập, AGENTS.md mục 3). Cổng xem
ảnh của Compose (deploy/docker/viewer-gateway.conf) chuyển tiếp analysis/mask/eligibility dưới /api/xem-anh/ai sau
khi kiểm quyền qua RIS.

  GET  /health                                 GPU, model, kết nối PACS
  GET  /api/ai/studies                         danh sách ca trên PACS + có chạy AI được không (cho màn demo)
  GET  /api/ai/studies/{uid}/analysis          ai_analysis; 404 = NOT_TRIGGERED
  GET  /api/ai/studies/{uid}/mask              mask nhãn 0..3 (gzip+base64) + hình học lát, cho OHIF vẽ overlay
  GET  /api/ai/studies/{uid}/eligibility       ca có đủ 4 chuỗi T1/T1c/T2/FLAIR không
  POST /api/ai/studies/{uid}/analysis          chạy AI (202 + PENDING). ?force=true để chạy lại ca đã READY
"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from .config import Settings, get_settings
from .orthanc import OrthancClient, OrthancError, is_valid_uid
from .service import AnalysisService, Busy, NotEligible

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


def create_app(settings: Settings | None = None, service: AnalysisService | None = None) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if service is None:
            orthanc = OrthancClient(settings.orthanc_url, settings.orthanc_user, settings.orthanc_password)
            app.state.svc = AnalysisService(settings, orthanc)
        else:
            app.state.svc = service
        yield

    app = FastAPI(title="VR-RIS AI inference (local GPU)", version="0.1.0", lifespan=lifespan,
                  docs_url=None, redoc_url=None, openapi_url=None)   # không lộ schema ra ngoài
    app.add_middleware(CORSMiddleware, allow_origins=settings.allowed_origins,
                       allow_methods=["GET", "POST"], allow_headers=["Content-Type"])

    def svc() -> AnalysisService:
        return app.state.svc

    def valid(uid: str) -> str:
        if not is_valid_uid(uid):
            raise HTTPException(422, "StudyInstanceUID không hợp lệ")
        return uid

    @app.get("/health")
    def health():
        import torch

        s = svc()
        cuda = torch.cuda.is_available()
        return {
            "status": "ok",
            "device_setting": settings.device,
            "cuda_available": cuda,
            "gpu": torch.cuda.get_device_name(0) if cuda else None,
            "gpu_memory_gb": round(torch.cuda.get_device_properties(0).total_memory / 1024 ** 3, 1) if cuda else None,
            "torch": torch.__version__,
            "model_path": settings.model_path.name if settings.model_path else None,
            "model_found": bool(settings.model_path and settings.model_path.is_file()),
            "model_loaded": s.models.loaded(),
            "pacs_reachable": s.orthanc.ping(),
            "preprocess": settings.preprocess,
        }

    @app.get("/api/ai/studies")
    def list_studies():
        try:
            studies = svc().orthanc.list_studies()
        except OrthancError as e:
            raise HTTPException(502, f"Không đọc được PACS: {e}")
        out = []
        for st in studies:
            tags = st.get("MainDicomTags", {})
            uid = tags.get("StudyInstanceUID", "")
            if not is_valid_uid(uid):
                continue
            try:
                el = svc().eligibility(uid)
            except OrthancError:
                el = {"eligible": False, "reason": "Không đọc được PACS."}
            rec = svc().get_public(uid)
            out.append({"study_instance_uid": uid, "description": tags.get("StudyDescription", ""),
                        "series_count": len(st.get("Series", [])), "eligible": el["eligible"],
                        "reason": el["reason"], "ai_status": rec["status"] if rec else "NOT_TRIGGERED"})
        return out

    @app.get("/api/ai/studies/{uid}/analysis")
    def get_analysis(uid: str):
        rec = svc().get_public(valid(uid))
        if rec is None:
            raise HTTPException(404, "NOT_TRIGGERED")
        return rec

    @app.get("/api/ai/studies/{uid}/mask")
    def get_mask(uid: str):
        m = svc().get_mask(valid(uid))
        if m is None:
            raise HTTPException(404, "Chưa có mask cho ca này.")
        return m

    @app.get("/api/ai/studies/{uid}/eligibility")
    def eligibility(uid: str):
        try:
            return svc().eligibility(valid(uid))
        except OrthancError as e:
            raise HTTPException(502, f"Không đọc được PACS: {e}")

    @app.post("/api/ai/studies/{uid}/analysis", status_code=202)
    def trigger(uid: str, force: bool = Query(False)):
        try:
            return svc().trigger(valid(uid), force=force)
        except Busy:
            raise HTTPException(409, "Ca này đang được AI phân tích.")
        except NotEligible as e:
            raise HTTPException(422, e.reason)
        except OrthancError as e:
            raise HTTPException(502, f"Không đọc được PACS: {e}")

    return app

