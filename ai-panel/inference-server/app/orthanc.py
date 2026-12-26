"""Client tới PACS (Orthanc) qua REST — doc/11 mục 1.1: AI lấy ảnh TỪ PACS, ghi SEG NGƯỢC VÀO PACS.

Chạy phía server nên không vướng CORS. UID do trình duyệt gửi lên chỉ được đưa vào tên tệp/thư mục sau khi
đã qua `is_valid_uid` (chỉ chữ số và dấu chấm).
"""
from __future__ import annotations

import re
from pathlib import Path

import requests

UID_RE = re.compile(r"^[0-9]+(\.[0-9]+)*$")   # StudyInstanceUID hợp lệ: số cách nhau bởi dấu chấm


def is_valid_uid(uid: str) -> bool:
    return 0 < len(uid) <= 64 and bool(UID_RE.match(uid))


class OrthancError(RuntimeError):
    """Orthanc không trả lời / trả lời lỗi."""


class OrthancClient:
    def __init__(self, base_url: str, user: str | None = None, password: str | None = None,
                 timeout: float = 30.0):
        self.base = base_url.rstrip("/")
        self.timeout = timeout
        self.s = requests.Session()
        if user:
            self.s.auth = (user, password or "")

    # ---- cơ bản ----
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

    # ---- tìm ca ----
    def find_study(self, study_uid: str) -> str | None:
        """StudyInstanceUID -> Orthanc ID (None nếu không có)."""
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
        """Danh sách series (đã expand) của một study."""
        return self._get(f"/studies/{study_id}/series", params={"expand": "true"}).json()

    def instance_tags(self, instance_id: str) -> dict:
        return self._get(f"/instances/{instance_id}/simplified-tags").json()

    # ---- tải ảnh về thư mục tạm ----
    def download_series(self, series: dict, dest: Path) -> int:
        """Tải mọi instance của series về `dest` (tên tệp theo thứ tự, KHÔNG dùng tên từ máy khách)."""
        dest.mkdir(parents=True, exist_ok=True)
        n = 0
        for i, inst in enumerate(series["Instances"]):
            data = self._get(f"/instances/{inst}/file").content
            (dest / f"{i:05d}.dcm").write_bytes(data)
            n += 1
        return n

    # ---- ghi kết quả ----
    def upload_instance(self, path: Path) -> dict:
        try:
            r = self.s.post(f"{self.base}/instances", data=path.read_bytes(), timeout=120,
                            headers={"Content-Type": "application/dicom"})
            r.raise_for_status()
        except requests.RequestException as e:
            raise OrthancError(f"POST /instances: {e}") from e
        return r.json()

    def delete_series_if_seg(self, series_uid: str) -> bool:
        """Xóa ĐÚNG MỘT series SEG do chính dịch vụ này tạo ra trước đó (chạy lại AI thì thay bản cũ).

        Chỉ xóa khi: tìm thấy đúng SeriesInstanceUID và Modality == SEG. Không động vào series nào khác.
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
