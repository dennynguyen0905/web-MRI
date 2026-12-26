"""Máy chủ tĩnh phục vụ ảnh DICOM cho OHIF đọc.

Chỉ làm một việc: đưa file trong `ohif/dicom_out` ra qua HTTP, kèm hai thứ mà
`http.server` sẵn có không đặt đúng:

  * **CORS** — trang chạy ở cổng 3000, ảnh ở cổng 8080. Khác cổng là khác nguồn,
    trình duyệt chặn nếu không có header cho phép.
  * **Kiểu nội dung** — file .dcm phải báo là `application/dicom`, không thì
    trình duyệt đoán nhầm thành file tải về.

    python ohif/serve_dicom.py            # cổng 8080
    python ohif/serve_dicom.py --cong 9000
"""
from __future__ import annotations

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
THU_MUC = ROOT / "ohif" / "dicom_out"


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        # Ảnh không đổi nên cho trình duyệt nhớ lại, đỡ phải tải lại 620 file
        self.send_header("Cache-Control", "public, max-age=86400")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def guess_type(self, path):
        p = str(path).lower()
        if p.endswith(".dcm"):
            return "application/dicom"
        if p.endswith(".json"):
            return "application/json"
        return super().guess_type(path)

    def log_message(self, fmt, *args):
        pass                              # 620 dòng log mỗi lần mở ca thì không đọc nổi


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cong", type=int, default=8080)
    args = ap.parse_args()

    if not THU_MUC.is_dir():
        raise SystemExit(f"khong co {THU_MUC} — chay nifti_to_dicom.py truoc")

    handler = partial(Handler, directory=str(THU_MUC))
    srv = ThreadingHTTPServer(("127.0.0.1", args.cong), handler)
    print(f"Dang phuc vu {THU_MUC.relative_to(ROOT)} tai http://localhost:{args.cong}")
    print("Bam Ctrl+C de dung.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nDa dung.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
