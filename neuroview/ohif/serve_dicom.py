"""May chu tinh phuc vu anh DICOM cho OHIF doc.

Chi lam mot viec: dua file trong `ohif/dicom_out` ra qua HTTP, kem hai thu ma
`http.server` san co khong dat dung:

  * **CORS** — trang chay o cong 3000, anh o cong 8080. Khac cong la khac nguon,
    trinh duyet chan neu khong co header cho phep.
  * **Kieu noi dung** — file .dcm phai bao la `application/dicom`, khong thi
    trinh duyet doan nham thanh file tai ve.

    python ohif/serve_dicom.py            # cong 8080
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
        # Anh khong doi nen cho trinh duyet nho lai, do phai tai lai 620 file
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
        pass                              # 620 dong log moi lan mo ca thi khong doc noi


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
