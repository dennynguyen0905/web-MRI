"""Client toi PACS (Orthanc) qua REST — doc/11 muc 1.1: AI lay anh TU PACS, ghi SEG NGUOC VAO PACS.

Chay phia server nen khong vuong CORS. KHONG bao gio de URL/UID di vao ten tep ma khong qua
`_safe_name` (UID do trinh duyet gui len).
"""
from __future__ import annotations

import re
from pathlib import Path

import requests

UID_RE = re.compile(r"^[0-9]+(\.[0-9]+)*$")   # StudyInstanceUID hop le: so cach nhau boi dau cham


def is_valid_uid(uid: str) -> bool:
    return 0 < len(uid) <= 64 and bool(UID_RE.match(uid))


class OrthancError(RuntimeError):
    """Orthanc khong tra loi / tra loi loi."""


class OrthancClient:
    def __init__(self, base_url: str, user: str | None = None, password: str | None = None,
                 timeout: float = 30.0):
        self.base = base_url.rstrip("/")
        self.timeout = timeout
        self.s = requests.Session()
        if user:
            self.s.auth = (user, password or "")

    # ---- co ban ----
    def _get(self, path: str, **kw):
        try:
            r = self.s.get(f"{self.base}{path}", timeout=self.timeout, **kw)
            r.raise_for_status()
            return r
        except requests.RequestException as e:
            raise OrthancError(f"GET {path}: {e}") from e

    def ping(self) -> bool:
        try:
            self.s.get(f"{self.base}/system", timeout=3).raise_for_status()
            return True
        except requests.RequestException:
            return False

    # ---- tim ca ----
    def find_study(self, study_uid: str) -> str | None:
        """StudyInstanceUID -> Orthanc ID (None neu khong co)."""
        try:
            r = self.s.post(f"{self.base}/tools/find", timeout=self.timeout, json={
                "Level": "Study", "Query": {"StudyInstanceUID": study_uid}, "Limit": 2})
            r.raise_for_status()
        except requests.RequestException as e:
            raise OrthancError(f"tools/find: {e}") from e
        ids = r.json()
        return ids[0] if ids else None

    def list_studies(self) -> list[dict]:
        return self._get("/studies", params={"expand": "true"}).json()

    def study_series(self, study_id: str) -> list[dict]:
        """Danh sach series (da expand) cua mot study."""
        return self._get(f"/studies/{study_id}/series", params={"expand": "true"}).json()

    def instance_tags(self, instance_id: str) -> dict:
        return self._get(f"/instances/{instance_id}/simplified-tags").json()

    # ---- tai anh ve thu muc tam ----
    def download_series(self, series: dict, dest: Path) -> int:
        """Tai moi instance cua series ve `dest` (ten tep theo thu tu, KHONG dung ten tu may khach)."""
        dest.mkdir(parents=True, exist_ok=True)
        n = 0
        for i, inst in enumerate(series["Instances"]):
            data = self._get(f"/instances/{inst}/file").content
            (dest / f"{i:05d}.dcm").write_bytes(data)
            n += 1
        return n

    # ---- ghi ket qua ----
    def upload_instance(self, path: Path) -> dict:
        try:
            r = self.s.post(f"{self.base}/instances", data=path.read_bytes(), timeout=120,
                            headers={"Content-Type": "application/dicom"})
            r.raise_for_status()
        except requests.RequestException as e:
            raise OrthancError(f"POST /instances: {e}") from e
        return r.json()

    def delete_series_if_seg(self, series_uid: str) -> bool:
        """Xoa DUNG MOT series SEG do chinh dich vu nay tao ra truoc do (chay lai AI thi thay ban cu).

        Chi xoa khi: tim thay dung SeriesInstanceUID va Modality == SEG. Khong dong vao series nao khac.
        """
        try:
            r = self.s.post(f"{self.base}/tools/find", timeout=self.timeout, json={
                "Level": "Series", "Query": {"SeriesInstanceUID": series_uid, "Modality": "SEG"}})
            r.raise_for_status()
            ids = r.json()
            if len(ids) != 1:
                return False
            self.s.delete(f"{self.base}/series/{ids[0]}", timeout=self.timeout).raise_for_status()
            return True
        except requests.RequestException:
            return False
