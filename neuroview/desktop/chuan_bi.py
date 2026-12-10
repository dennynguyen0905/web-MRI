"""Gom bo giao dien da dung va anh mau vao thu muc desktop/ truoc khi dong goi.

    python desktop/chuan_bi.py

Chay truoc buoc nay:
    cd OHIF_Viewers/platform/app
    NODE_ENV=production APP_CONFIG=config/desktop.js PUBLIC_URL=/ \
        npx rspack build --config .webpack/webpack.pwa.js
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
_DIST_LOCAL = ROOT / "OHIF_Viewers" / "platform" / "app" / "dist"
_DIST_BUILD = Path("C:/ohif_build/OHIF_Viewers/platform/app/dist")
DIST = _DIST_LOCAL if _DIST_LOCAL.exists() else _DIST_BUILD
DICOM_OUT = ROOT / "ohif" / "dicom_out"
DESKTOP = Path(__file__).resolve().parent
GIAO_DIEN = DESKTOP / "giao_dien"
DU_LIEU = DESKTOP / "du_lieu"

# Ca kem theo ban cai. Chi mot ca: moi ca nang 72 MB, kem hai ca la ban cai
# phinh them chung ay. Ca thu hai de nguoi dung tu tha vao neu can.
CA_KEM_THEO = "BraTS-GLI-01748-000"

# Dia chi may chu do tien trinh Electron cap luc chay, chua biet truoc duoc.
GOC = "__ORIGIN__/du_lieu"

sys.path.insert(0, str(ROOT / "ohif"))


def chep_giao_dien() -> None:
    if not DIST.exists():
        raise SystemExit(f"chua co ban dung tai {DIST} — dung bang rspack truoc")

    if GIAO_DIEN.exists():
        shutil.rmtree(GIAO_DIEN)
    GIAO_DIEN.mkdir(parents=True)

    n, bo = 0, 0
    for f in DIST.rglob("*"):
        if f.is_dir():
            continue
        # Bo file .map: chung chiem 91 MB, chi phuc vu viec go loi cua nguoi lam
        # phan mem. Ban phat cho benh vien khong can, ma con lo ca ma nguon.
        if f.suffix == ".map":
            bo += 1
            continue
        dich = GIAO_DIEN / f.relative_to(DIST)
        dich.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(f, dich)
        n += 1

    cau_hinh = GIAO_DIEN / "app-config.js"
    if "__ORIGIN__" not in cau_hinh.read_text(encoding="utf8"):
        raise SystemExit(
            "app-config.js khong con dau hieu __ORIGIN__ — co le da dung nham "
            "cau hinh khac config/desktop.js"
        )

    # Bay da dinh mot lan: dung bang Git Bash thi PUBLIC_URL='/' bi doi thanh
    # duong dan Windows (C:/.../Git/), index.html tro vao thu muc cai Git va
    # trang mo ra trang tron — khong bao loi gi het. Dung bang PowerShell.
    import re

    html = (GIAO_DIEN / "index.html").read_text(encoding="utf8")
    xau = [s for s in re.findall(r'src="([^"]+)"', html) if re.match(r"^[A-Za-z]:/", s)]
    if xau:
        raise SystemExit(
            "index.html tro vao duong dan tuyet doi tren o dia: "
            f"{xau[0]}\nDung lai bang PowerShell, dung dung Git Bash "
            "(no doi PUBLIC_URL='/' thanh duong dan Windows)."
        )

    dung = sum(f.stat().st_size for f in GIAO_DIEN.rglob("*") if f.is_file())
    print(f"giao dien : {n} tep ({dung / 1024 / 1024:.0f} MB), bo {bo} tep .map")


def chep_du_lieu() -> None:
    from make_dicomjson import dung_ca

    nguon = DICOM_OUT / CA_KEM_THEO
    if not nguon.exists():
        raise SystemExit(f"khong thay ca mau {nguon}")

    if DU_LIEU.exists():
        shutil.rmtree(DU_LIEU)
    DU_LIEU.mkdir(parents=True)

    shutil.copytree(nguon, DU_LIEU / CA_KEM_THEO)

    # Sinh lai file mo ta: dia chi tung anh phai tro vao may chu noi bo cua phan
    # mem, khong phai localhost:8080 nhu ban demo chay bang Python.
    st = dung_ca(nguon, GOC)
    ra = DU_LIEU / f"{CA_KEM_THEO}.json"
    ra.write_text(json.dumps({"studies": [st]}, ensure_ascii=False), encoding="utf8")

    dung = sum(f.stat().st_size for f in DU_LIEU.rglob("*") if f.is_file())
    print(f"du lieu   : ca {CA_KEM_THEO} ({dung / 1024 / 1024:.0f} MB)")
    print(f"            {st['NumInstances']} anh, UID ...{st['StudyInstanceUID'][-12:]}")


def main() -> int:
    if not (DESKTOP / "bieu_tuong.ico").exists():
        raise SystemExit("chua co bieu_tuong.ico — chay desktop/tao_bieu_tuong.py")

    chep_giao_dien()
    chep_du_lieu()
    print("\nBuoc tiep:")
    print("  cd desktop")
    print("  npm install")
    print("  npm start          # thu chay truoc khi dong goi")
    print("  npm run dist       # ra ban cai trong desktop/ban_cai/")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
