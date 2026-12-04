"""Vong doi mot `ai_analysis`: xep hang, chay MOT job mot luc tren GPU, luu JSON de song sot khoi dong lai.

Hinh dang ban ghi == `AiAnalysis` trong ai-panel/src/types/aiAnalysis.ts (+ `progress`, `measurements`,
`warnings` la truong them). KHONG co ten/ma benh nhan trong ban ghi: chi StudyInstanceUID va so do.
"""
from __future__ import annotations

import base64
import gzip
import json
import logging
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from .config import Settings
from .orthanc import OrthancClient, is_valid_uid
from .pipeline import ModelCache, PipelineError, AnalysisTimeout, check_eligibility, run

log = logging.getLogger("ai")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class Busy(Exception):
    """Ca nay dang co mot luot chay (PENDING)."""


class NotEligible(Exception):
    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


class AnalysisService:
    def __init__(self, settings: Settings, orthanc: OrthancClient):
        self.settings, self.orthanc = settings, orthanc
        self.models = ModelCache()
        self._lock = threading.Lock()
        self._records: dict[str, dict] = {}
        # Mot luong: GPU chi chay mot ca mot luc (xep hang cac ca con lai).
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="ai-job")
        self._dir = settings.work_dir / "analyses"
        self._dir.mkdir(parents=True, exist_ok=True)
        self._mask_dir = settings.work_dir / "masks"
        self._mask_dir.mkdir(parents=True, exist_ok=True)
        self._load_persisted()

    # ---- luu tru ----------------------------------------------------------------------------
    def _path(self, uid: str) -> Path:
        return self._dir / f"{uid}.json"            # uid da qua is_valid_uid (chi so va dau cham)

    def _save(self, rec: dict) -> None:
        tmp = self._path(rec["study_instance_uid"]).with_suffix(".tmp")
        tmp.write_text(json.dumps(rec, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self._path(rec["study_instance_uid"]))        # ghi nguyen tu

    def _load_persisted(self) -> None:
        for f in self._dir.glob("*.json"):
            try:
                rec = json.loads(f.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            if rec.get("status") == "PENDING":
                # May chu bi tat giua chung -> khong ai con chay ca nay. Dung de treo 'dang phan tich' mai.
                rec.update(status="FAILED", error_reason="MAY_CHU_KHOI_DONG_LAI", completed_at=_now(), progress=None)
                self._save(rec)
            self._records[rec["study_instance_uid"]] = rec

    # ---- doc ----------------------------------------------------------------------------------
    def get(self, uid: str) -> dict | None:
        with self._lock:
            rec = self._records.get(uid)
            return dict(rec) if rec else None

    # ---- mask cho vien xem (OHIF) -------------------------------------------------------------
    def _save_mask(self, uid: str, meta: dict, arr) -> None:
        (self._mask_dir / f"{uid}.json").write_text(json.dumps(meta), encoding="utf-8")
        (self._mask_dir / f"{uid}.bin.gz").write_bytes(gzip.compress(arr.astype("uint8").tobytes(), 6))

    def _drop_mask(self, uid: str) -> None:
        for suffix in (".json", ".bin.gz"):
            (self._mask_dir / f"{uid}{suffix}").unlink(missing_ok=True)

    def get_mask(self, uid: str) -> dict | None:
        """Mask nhan 0..3 [lat, hang, cot] uint8, gzip + base64, kem hinh hoc lat. None neu chua co."""
        mp, bp = self._mask_dir / f"{uid}.json", self._mask_dir / f"{uid}.bin.gz"
        if not (mp.is_file() and bp.is_file()):
            return None
        return {**json.loads(mp.read_text(encoding="utf-8")),
                "data_gzip_b64": base64.b64encode(bp.read_bytes()).decode("ascii")}

    def eligibility(self, uid: str) -> dict:
        return check_eligibility(uid, self.orthanc)

    # ---- kich hoat -----------------------------------------------------------------------------
    def trigger(self, uid: str, force: bool = False) -> dict:
        if not is_valid_uid(uid):
            raise ValueError("StudyInstanceUID không hợp lệ")
        with self._lock:
            cur = self._records.get(uid)
            if cur and cur["status"] == "PENDING":
                raise Busy()
            if cur and cur["status"] == "READY" and not force:
                return self._public(cur)               # da co ket qua — khong chay lai am tham
            prev_seg = (cur or {}).get("seg_series_instance_uid")
        el = self.eligibility(uid)
        if not el["eligible"]:
            raise NotEligible(el["reason"])
        rec = {
            "study_instance_uid": uid, "model_name": self.settings.model_name,
            "model_version": self.settings.model_version, "status": "PENDING",
            "triggered_at": _now(), "completed_at": None, "error_reason": None, "findings": [],
            "progress": {"step": "xep_hang", "ratio": 0.0, "message": "Đang xếp hàng…"},
            "measurements": None, "warnings": [],
            "_prev_seg": prev_seg,
        }
        with self._lock:
            self._records[uid] = rec
            self._save(rec)
        self._pool.submit(self._job, uid)
        return self._public(rec)

    def _progress(self, uid: str, step: str, ratio: float, message: str) -> None:
        with self._lock:
            rec = self._records[uid]
            rec["progress"] = {"step": step, "ratio": round(ratio, 3), "message": message}

    def _job(self, uid: str) -> None:
        with self._lock:
            prev = self._records[uid].get("_prev_seg")
        outcome: dict
        try:
            res = run(uid, self.settings, self.orthanc, self.models,
                      lambda s, r, m: self._progress(uid, s, r, m), prev)
            if res.mask:
                self._save_mask(uid, *res.mask)
            else:
                self._drop_mask(uid)
            outcome = {"status": "READY", "findings": res.findings, "measurements": res.measurements,
                       "warnings": res.warnings, "seg_series_instance_uid": res.seg_series_uid}
        except AnalysisTimeout:
            outcome = {"status": "TIMEOUT", "error_reason": "QUA_THOI_GIAN"}
        except PipelineError as e:
            log.warning("AI %s that bai [%s]: %s", uid, e.reason, e)
            outcome = {"status": "FAILED", "error_reason": e.reason, "_detail": str(e)}
        except Exception as e:                       # loi la: van phai chuyen ve FAILED, khong de treo PENDING
            log.exception("AI %s loi khong luong truoc", uid)
            outcome = {"status": "FAILED", "error_reason": "SUY_LUAN_LOI", "_detail": f"{type(e).__name__}: {e}"}
        with self._lock:
            rec = self._records[uid]
            rec.update(outcome)
            rec["completed_at"], rec["progress"] = _now(), None
            self._save(rec)

    @staticmethod
    def _public(rec: dict) -> dict:
        """Bo cac truong noi bo (bat dau bang '_')."""
        return {k: v for k, v in rec.items() if not k.startswith("_")}

    def get_public(self, uid: str) -> dict | None:
        rec = self.get(uid)
        return self._public(rec) if rec else None
