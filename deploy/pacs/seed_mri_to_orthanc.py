#!/usr/bin/env python3
"""
Nạp ảnh MRI THẬT (công khai) cho các ca MRI của RIS vào Orthanc, để nút "Xem ảnh" mở được ảnh.

Vì sao cần: seed V13/V16/V17 chỉ ghi `study.study_instance_uid` cho các ca đã chụp; UID đó chỉ có ý nghĩa khi Orthanc
(PACS) có study cùng UID. Dữ liệu ảnh nằm trong volume Docker của Orthanc, KHÔNG nằm trong git.

Nguồn ảnh: MSD Task01 BrainTumour (Medical Segmentation Decathlon, CC-BY-SA, đã ẩn danh) — thư mục
`public_data/msd_braintumour` (BRATS_001…004). Bốn study nguồn đã được chuyển sang DICOM và nạp sẵn vào Orthanc với
PatientID `MSD-BRATS001`…`004` (xem README.md ở thư mục này). Script này KHÔNG chuyển NIfTI → DICOM; nó NHÂN BẢN các
study nguồn trong Orthanc (API `/studies/{id}/modify`, KeepSource) và gán lại StudyInstanceUID, AccessionNumber, PatientID,
PatientName… theo `mri_demo_cases.json` (đúng cách các ca 4, 10, 11 đã làm). Series/SOP UID được Orthanc sinh mới.

Chạy (Orthanc phải đang chạy, mặc định http://localhost:8042; không cần đăng nhập vì chỉ mở trong mạng cục bộ):
    python deploy/pacs/seed_mri_to_orthanc.py             # nạp các ca còn thiếu (chạy lại an toàn — ca đã có thì bỏ qua)
    python deploy/pacs/seed_mri_to_orthanc.py --dry-run   # chỉ báo ca nào sẽ nạp
Biến môi trường: ORTHANC_URL (mặc định http://localhost:8042).

Mỗi ca nhân bản thêm ~74 MB vào Orthanc. Toàn bộ là dữ liệu công khai, không phải bệnh nhân thật (AGENTS.md mục 3);
họ tên, mã bệnh nhân, accession là dữ liệu hư cấu của seed RIS.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

ORTHANC = os.environ.get("ORTHANC_URL", "http://localhost:8042").rstrip("/")
CASES = Path(__file__).resolve().parent / "mri_demo_cases.json"
DESCRIPTION = "MRI so nao (anh nghien cuu cong khai MSD, khong phai benh nhan cua he thong)"


def call(method: str, path: str, body=None, timeout: int = 600):
    data = None if body is None else json.dumps(body).encode("utf-8")
    req = urllib.request.Request(ORTHANC + path, data=data, method=method,
                                 headers={"Content-Type": "application/json"} if data else {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8") or "null")
    except urllib.error.HTTPError as e:
        raise SystemExit(f"Orthanc {method} {path} -> HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:300]}")
    except urllib.error.URLError as e:
        raise SystemExit(f"Không nối được Orthanc ở {ORTHANC} ({e.reason}). Đã bật docker compose chưa?")


def find_study(**tags) -> str | None:
    ids = call("POST", "/tools/find", {"Level": "Study", "Query": tags, "Expand": False})
    return ids[0] if ids else None


def fix_in_place(study_orthanc_id: str, c: dict, label: str, dry: bool) -> bool:
    """Sửa PatientID/PatientName/Accession/giới tính của study đã có cho khớp DB RIS; giữ nguyên mọi UID.

    Trả True nếu đã (hoặc sẽ) sửa, False nếu đã khớp sẵn. Orthanc tạo bản sao đã sửa rồi xoá bản gốc (KeepSource=false);
    UID Study/Series/SOP giữ nguyên nên lớp phân đoạn AI (DICOM SEG) vẫn trỏ đúng.
    """
    info = call("GET", f"/studies/{study_orthanc_id}")
    cur_p, cur_s = info.get("PatientMainDicomTags", {}), info["MainDicomTags"]
    want = {"PatientID": c["patient_id"], "PatientName": c["patient_name"],
            "AccessionNumber": c["accession_number"]}
    if c.get("patient_sex"):
        want["PatientSex"] = c["patient_sex"]
    have = {**cur_s, **cur_p}
    if all(have.get(k, "") == v for k, v in want.items()):
        print(f"  khớp    {label}")
        return False
    if dry:
        print(f"  sẽ sửa  {label}: " + ", ".join(f"{k} {have.get(k, '')!r}->{v!r}" for k, v in want.items() if have.get(k, "") != v))
        return True
    if have.get("PatientID", "") == want["PatientID"]:
        # Orthanc ID = hash(PatientID, StudyUID, SeriesUID, SOPUID): giữ nguyên PatientID + mọi UID thì bản sửa trùng ID
        # với bản gốc, và KeepSource=false sẽ xoá luôn cả bản sửa (đã làm mất ca 4 khi thử, 2026-12-12). Không cho làm.
        raise SystemExit(f"{label}: PatientID không đổi nên không sửa tại chỗ được — xoá study rồi nạp lại bằng cách nhân bản (bỏ \"sua_tai_cho\").")
    before = call("GET", f"/studies/{study_orthanc_id}/statistics")["CountInstances"]
    res = call("POST", f"/studies/{study_orthanc_id}/modify", {
        "Replace": want, "Force": True, "KeepSource": True,
        "Keep": ["StudyInstanceUID", "SeriesInstanceUID", "SOPInstanceUID"]})
    new_id = res.get("ID")
    after = call("GET", f"/studies/{new_id}/statistics")["CountInstances"] if new_id else -1
    if not new_id or new_id == study_orthanc_id or after != before:
        raise SystemExit(f"LỖI: {label} có {before} ảnh trước khi sửa, {after} ở bản sửa — giữ nguyên bản gốc, không xoá gì.")
    call("DELETE", f"/studies/{study_orthanc_id}")  # chỉ xoá bản gốc sau khi bản sửa đã đủ ảnh
    after = call("GET", f"/studies/{new_id}/statistics")["CountInstances"]
    print(f"  đã sửa  {label} ({after} ảnh, UID giữ nguyên)")
    return True


def main() -> int:
    dry = "--dry-run" in sys.argv
    cases = json.loads(CASES.read_text(encoding="utf-8"))["cases"]
    added = skipped = 0
    for c in cases:
        label = f"ca {c['study_id']} ({c['patient_id']}, {c['patient_name']})"
        existing = find_study(StudyInstanceUID=c["study_instance_uid"])
        if existing and c.get("sua_tai_cho"):
            if fix_in_place(existing, c, label, dry):
                added += 1
            else:
                skipped += 1
            continue
        if existing:
            print(f"  đã có   {label}")
            skipped += 1
            continue
        src = find_study(PatientID=c["source_patient_id"])
        if not src:
            print(f"  THIẾU study nguồn PatientID={c['source_patient_id']} trong Orthanc — xem deploy/pacs/README.md để nạp ảnh nguồn.")
            return 1
        if dry:
            print(f"  sẽ nạp  {label}  <- {c['source_patient_id']}")
            continue
        replace = {
            "StudyInstanceUID": c["study_instance_uid"],
            "AccessionNumber": c["accession_number"],
            "PatientID": c["patient_id"],
            "PatientName": c["patient_name"],
            "PatientSex": c["patient_sex"],
            "PatientBirthDate": c["patient_birth_date"],
            "StudyDate": c["study_date"],
            "StudyTime": c["study_time"],
            "StudyDescription": DESCRIPTION,
            "StudyID": "1",
            "InstitutionName": "VR-RIS PACS Demo",
        }
        call("POST", f"/studies/{src}/modify", {"Replace": replace, "Force": True, "KeepSource": True})
        if not find_study(StudyInstanceUID=c["study_instance_uid"]):
            print(f"  LỖI: sau khi nhân bản vẫn không thấy study {c['study_instance_uid']}")
            return 1
        print(f"  đã nạp  {label}")
        added += 1
    print(f"Xong: nạp {added}, bỏ qua {skipped}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
