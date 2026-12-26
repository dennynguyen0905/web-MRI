"""Gom bộ giao diện đã dựng và ảnh mẫu vào thư mục desktop/ trước khi đóng gói.

    python desktop/chuan_bi.py

Chạy trước bước này (trên Windows dựng bằng PowerShell, đừng dùng Git Bash):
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

# Ca kèm theo bản cài. Chỉ một ca: mỗi ca nặng 72 MB, kèm hai ca là bản cài
# phình thêm chừng ấy. Ca thứ hai để người dùng tự thả vào nếu cần.
CA_KEM_THEO = "BraTS-GLI-01748-000"

# Địa chỉ máy chủ do tiến trình Electron cấp lúc chạy, chưa biết trước được.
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
        # Bỏ file .map: chúng chiếm 91 MB, chỉ phục vụ việc gỡ lỗi của người làm
        # phần mềm. Bản phát cho bệnh viện không cần, mà còn lộ cả mã nguồn.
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

    # Bẫy đã dính một lần: dựng bằng Git Bash thì PUBLIC_URL='/' bị đổi thành
    # đường dẫn Windows (C:/.../Git/), index.html trỏ vào thư mục cài Git và
    # trang mở ra trắng trơn — không báo lỗi gì hết. Dựng bằng PowerShell.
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

    # Sinh lại file mô tả: địa chỉ từng ảnh phải trỏ vào máy chủ nội bộ của phần
    # mềm, không phải localhost:8080 như bản demo chạy bằng Python.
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
