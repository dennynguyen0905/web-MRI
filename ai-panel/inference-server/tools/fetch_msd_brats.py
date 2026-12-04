"""Tai vai ca u nao cong khai (MSD Task01_BrainTumour, CC-BY-SA 4.0) ma KHONG tai het goi 7,6 GB.

File goc la mot tep .tar tren S3 (msd-for-monai.s3-us-west-2.amazonaws.com), may chu ho tro HTTP Range nen chi lay dung
khoang byte cua tung anh (~10 MB/ca). Vi tri 4 ca BRATS_001..004 duoc ghi san (tep bat bien) va duoc doi chieu voi
ten trong header tar truoc khi luu — lech la dung lai, khong ghi bua.

    python tools/fetch_msd_brats.py --out <thu_muc_ngoai_repo> --cases BRATS_001 BRATS_002

Ket qua: <out>/imagesTr/BRATS_001.nii.gz ... (dung cho tools/import_msd_brats.py --images <out>/imagesTr).
KHONG de du lieu trong repo (AGENTS.md muc 3). Trich dan: Antonelli et al., Nature Communications 2022.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import nibabel as nib
import requests

URL = "https://msd-for-monai.s3-us-west-2.amazonaws.com/Task01_BrainTumour.tar"
# ten ca -> (vi tri du lieu trong tar, so byte). Lay tu danh muc header cua chinh tep tar.
KNOWN = {
    "BRATS_001": (2163074560, 10641910),
    "BRATS_002": (4162230272, 11432262),
    "BRATS_003": (1312093184, 12178064),
    "BRATS_004": (2517255168, 9038753),
}
CHUNK = 8 * 2**20


def _range(sess: requests.Session, a: int, b: int) -> bytes:
    """Lay byte [a, b] (bao gom hai dau)."""
    r = sess.get(URL, headers={"Range": f"bytes={a}-{b}"}, timeout=120)
    if r.status_code != 206:
        sys.exit(f"May chu khong tra 206 cho Range {a}-{b} (nhan {r.status_code}).")
    return r.content


def fetch_case(sess: requests.Session, case: str, out: Path) -> Path:
    off, size = KNOWN[case]
    dest = out / "imagesTr" / f"{case}.nii.gz"
    if dest.exists() and dest.stat().st_size == size:
        print(f"{case}: da co, bo qua")
        return dest
    header = _range(sess, off - 512, off - 1)                      # header tar nam ngay truoc du lieu
    name = header[:100].split(b"\0")[0].decode(errors="replace")
    declared = int(header[124:136].split(b"\0")[0].strip() or b"0", 8)
    if f"{case}.nii.gz" not in name or declared != size:
        sys.exit(f"{case}: header tar khong khop (ten '{name}', {declared} byte) — tep nguon da doi, dung lai.")
    data = bytearray()
    pos = off
    while pos < off + size:
        data += _range(sess, pos, min(pos + CHUNK, off + size) - 1)
        pos += CHUNK
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(bytes(data))
    shape = nib.load(str(dest)).shape                               # doc duoc + dung hinh dang moi coi la xong
    if shape != (240, 240, 155, 4):
        dest.unlink()
        sys.exit(f"{case}: hinh dang la {shape}, can (240, 240, 155, 4) — da xoa tep.")
    print(f"{case}: {size / 2**20:.1f} MB OK -> {dest}")
    return dest


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=Path, required=True, help="thu muc dich (NGOAI repo)")
    ap.add_argument("--cases", nargs="+", default=["BRATS_001", "BRATS_002"], choices=sorted(KNOWN))
    a = ap.parse_args()
    sess = requests.Session()
    for c in a.cases:
        fetch_case(sess, c, a.out)


if __name__ == "__main__":
    main()
