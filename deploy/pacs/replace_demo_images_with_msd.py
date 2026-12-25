#!/usr/bin/env python3
"""
Thay ảnh GIẢ LẬP ("DEMO X-quang ngực (gia lap)", 1 ảnh 512x512) trong Orthanc bằng ảnh MRI công khai MSD BrainTumour,
dùng chung cho nhiều ca (ảnh trùng nhau giữa các ca là chủ ý — chỉ để nút "Xem ảnh" có ảnh thật mở được).

Cách làm (không đổi StudyInstanceUID / Accession / PatientID / tên của ca RIS, nên deep-link OHIF vẫn đúng):
  1. Với mỗi study còn series giả lập (SeriesDescription chứa "(gia lap)"), nhân bản MỘT series nguồn
     (mặc định "T1 sau tiêm thuốc", ~17 MB, 155 ảnh) của study MSD-BRATS00x, luân phiên 001→004 cho đỡ đơn điệu.
     `/series/{id}/modify` với Replace StudyInstanceUID/PatientID… => Orthanc gộp series mới vào ĐÚNG study cũ.
  2. Chỉ khi series mới đủ số ảnh mới xoá series giả lập. Lỗi giữa chừng thì study vẫn còn ảnh cũ.
Nguồn ảnh: 4 study MSD đã nạp sẵn trong Orthanc (xem deploy/pacs/README.md mục 5). Không đụng study MSD nguồn, không đụng
các ca MRI đã nạp bằng seed_mri_to_orthanc.py (chúng không có series "(gia lap)").

    python deploy/pacs/replace_demo_images_with_msd.py --dry-run
    python deploy/pacs/replace_demo_images_with_msd.py
Biến môi trường: ORTHANC_URL (mặc định http://localhost:8042). Mỗi ca thêm ~17 MB. Dữ liệu công khai, không phải bệnh nhân thật.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request

ORTHANC = os.environ.get("ORTHANC_URL", "http://localhost:8042").rstrip("/")
SOURCES = ["MSD-BRATS001", "MSD-BRATS002", "MSD-BRATS003", "MSD-BRATS004"]
SOURCE_SERIES = "T1 sau tiêm thuốc"
MARK = "(gia lap)"
STUDY_DESC = "Anh demo MRI so nao (MSD BrainTumour, dung chung, khong phai benh nhan cua he thong)"
SERIES_DESC = "Anh demo dung chung - MSD BrainTumour T1ce"


def call(method: str, path: str, body=None, timeout: int = 600):
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(ORTHANC + path, data=data, method=method,
                                 headers={"Content-Type": "application/json; charset=utf-8"} if data else {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8") or "null")
    except urllib.error.HTTPError as e:
        raise SystemExit(f"Orthanc {method} {path} -> HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:300]}")
    except urllib.error.URLError as e:
        raise SystemExit(f"Không nối được Orthanc ở {ORTHANC} ({e.reason}). Đã bật docker compose chưa?")


def source_series() -> list[tuple[str, int]]:
    out = []
    for pid in SOURCES:
        studies = call("POST", "/tools/find", {"Level": "Study", "Query": {"PatientID": pid}})
        if not studies:
            raise SystemExit(f"THIẾU study nguồn PatientID={pid} trong Orthanc — xem deploy/pacs/README.md mục 5.")
        for sid in call("GET", f"/studies/{studies[0]}")["Series"]:
            s = call("GET", f"/series/{sid}")
            if s["MainDicomTags"].get("SeriesDescription") == SOURCE_SERIES:
                out.append((sid, len(s["Instances"])))
                break
        else:
            raise SystemExit(f"Study {pid} không có series '{SOURCE_SERIES}'.")
    return out


def main() -> int:
    dry = "--dry-run" in sys.argv
    sources = source_series()
    todo = []
    for study_id in call("GET", "/studies"):
        series = [call("GET", f"/series/{s}") for s in call("GET", f"/studies/{study_id}")["Series"]]
        fake = [s for s in series if MARK in (s["MainDicomTags"].get("SeriesDescription") or "")]
        if fake:
            todo.append((study_id, fake))
    print(f"{len(todo)} study còn ảnh giả lập.")
    done = 0
    for n, (study_id, fake) in enumerate(todo):
        inst = call("GET", f"/instances/{fake[0]['Instances'][0]}/tags?simplify")
        label = f"{inst.get('PatientID')} {inst.get('AccessionNumber')} ({inst.get('PatientName')})"
        src_id, src_count = sources[n % len(sources)]
        if dry:
            print(f"  sẽ thay {label} <- {SOURCES[n % len(sources)]}")
            continue
        replace = {k: inst[k] for k in ("PatientID", "PatientName", "StudyInstanceUID", "AccessionNumber",
                                        "StudyID", "StudyDate", "StudyTime") if inst.get(k)}
        replace["PatientBirthDate"] = inst.get("PatientBirthDate") or ""
        replace["PatientSex"] = inst.get("PatientSex") or ""
        replace["StudyDescription"] = STUDY_DESC
        replace["SeriesDescription"] = SERIES_DESC
        res = call("POST", f"/series/{src_id}/modify", {"Replace": replace, "Force": True, "KeepSource": True})
        new_id = res.get("ID")
        have = len(call("GET", f"/series/{new_id}")["Instances"]) if new_id else -1
        parent = call("GET", f"/series/{new_id}")["ParentStudy"] if new_id else None
        if have != src_count or parent != study_id:
            raise SystemExit(f"LỖI {label}: series mới có {have}/{src_count} ảnh, study cha {parent} (cần {study_id}) — "
                             "giữ nguyên ảnh giả lập, dừng.")
        for f in fake:
            call("DELETE", f"/series/{f['ID']}")
        print(f"  đã thay {label}: {have} ảnh")
        done += 1
    print(f"Xong: thay {done}/{len(todo)}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
