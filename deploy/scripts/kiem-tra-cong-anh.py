#!/usr/bin/env python3
"""Thử phá cổng ảnh (deploy/docker/viewer-gateway.conf): chưa đăng nhập, đoán ca khác, lách đường dẫn, ghi vào kho.

Chỉ đọc, không sửa dữ liệu; mỗi lần chạy ghi vài dòng LOGIN/VIEW_IMAGE vào audit_log. Chỉ dùng thư viện chuẩn.

    RIS_USER=bscdha RIS_PASSWORD=... python deploy/scripts/kiem-tra-cong-anh.py http://127.0.0.1:8091
    RIS_USER=bscdha RIS_PASSWORD=... python deploy/scripts/kiem-tra-cong-anh.py https://mri.dtree.dev

Mã thoát 0 = mọi phép thử đúng như mong đợi.
"""
import http.client
import json
import os
import sys

BASE = "/api/xem-anh"
CHAN = (302, 400, 401, 403, 404)
loi = 0


def goi(method, path, headers=None, body=None):
    lop = http.client.HTTPSConnection if GOC.startswith("https://") else http.client.HTTPConnection
    ket_noi = lop(GOC.split("://", 1)[1], timeout=30)
    # putrequest giữ nguyên đường dẫn; urllib/requests sẽ tự rút gọn ".." nên không thử được.
    ket_noi.putrequest(method, path)
    tat_ca = {"User-Agent": "Mozilla/5.0", "Connection": "close", **(headers or {})}
    if body is not None:
        tat_ca["Content-Length"] = str(len(body))
    for ten, gia_tri in tat_ca.items():
        ket_noi.putheader(ten, gia_tri)
    ket_noi.endheaders(body)
    r = ket_noi.getresponse()
    return r.status, r.getheaders(), r.read()


def kiem(ten, co, mong):
    global loi
    dung = co in (mong if isinstance(mong, tuple) else (mong,))
    loi += not dung
    print(("ok   " if dung else "SAI  ") + f"{ten}: {co}" + ("" if dung else f" (mong đợi {mong})"))


def mo_ca(token, study_id, cookie=None):
    h = {"Authorization": "Bearer " + token}
    if cookie:
        h["Cookie"] = cookie
    status, headers, body = goi("GET", f"/api/v1/studies/{study_id}/viewer-link", h)
    if status != 200:
        return None
    moi = [v for k, v in headers if k.lower() == "set-cookie" and v.startswith("vrris_viewer=")]
    return json.loads(body)["viewer_url"].rsplit("/", 1)[1], moi[0].split(";")[0], moi[0]


def main():
    than = json.dumps({"username": os.environ["RIS_USER"], "password": os.environ["RIS_PASSWORD"]}).encode()
    status, _, body = goi("POST", "/api/v1/auth/login", {"Content-Type": "application/json"}, than)
    if status != 200:
        sys.exit(f"Không đăng nhập được: {status}")
    token = json.loads(body)["access_token"]

    # Hai ca bất kỳ có ảnh: A được mở, B thì không.
    ca = []
    for study_id in range(1, 200):
        mo = mo_ca(token, study_id)
        if mo and mo[0] not in [c[1][0] for c in ca]:
            ca.append((study_id, mo))
        if len(ca) == 2:
            break
    if len(ca) < 2:
        sys.exit("Cần ít nhất hai ca có ảnh để thử.")
    (_, (a, cookie, cookie_day_du)), (id_b, (b, _, _)) = ca
    c = {"Cookie": cookie}
    dicom = f"{BASE}/dicom-web/studies/"

    kiem("cookie HttpOnly + SameSite=Strict", "HttpOnly" in cookie_day_du and "SameSite=Strict" in cookie_day_du, True)
    if GOC.startswith("https://"):
        kiem("cookie Secure", "Secure" in cookie_day_du, True)

    print("-- chưa đăng nhập")
    kiem("trang xem ảnh", goi("GET", f"{BASE}/viewer/{a}")[0], 302)
    kiem("ảnh", goi("GET", f"{dicom}{a}/series")[0], 401)
    kiem("file tĩnh", goi("GET", f"{BASE}/app-config.js")[0], 401)
    kiem("AI", goi("GET", f"{BASE}/ai/api/ai/studies/{a}/analysis")[0], 401)
    kiem("giả header", goi("GET", f"{dicom}{a}/series", {"X-Viewer-Study": a, "Authorization": "Bearer " + token})[0], 401)

    print("-- đã mở ca A")
    status, headers, _ = goi("GET", f"{dicom}{a}/series", c)
    kiem("ảnh ca A", status, 200)
    kiem("không cho lưu bản sao", "private, no-store" in [v for k, v in headers if k.lower() == "cache-control"], True)
    status, _, html = goi("GET", f"{BASE}/viewer/{a}", c)
    kiem("trang ca A", status, 200)
    kiem("trang còn nạp polyfill.io", b'src="https://polyfill.io' in html, False)

    print("-- tìm đường sang ca B hoặc cả kho")
    thu = {
        "ca B": f"{dicom}{b}/series", "trang ca B": f"{BASE}/viewer/{b}", "AI ca B": f"{BASE}/ai/api/ai/studies/{b}/analysis",
        "..": f"{dicom}{a}/../{b}/series", "%2e%2e": f"{dicom}{a}/%2e%2e/{b}/series", "..%2f": f"{dicom}{a}/..%2f{b}/series",
        "%252e": f"{dicom}{a}/%252e%252e/{b}/series", "//": f"{dicom}{a}//../{b}/series", ";": f"{dicom}{a};/../{b}/series",
        "%5c": f"{dicom}{a}/..%5c{b}/series", "%5c đầu": f"{dicom}{a}%5c..%5c{b}/series",
        "%5c sâu": f"{dicom}{a}/series/..%5c..%5c{b}/series", "%5c ra kho": f"{dicom}{a}/..%5c..%5c..%5cpatients",
        "\\ thô": f"{dicom}{a}/..\\{b}/series", "unicode": f"{dicom}{a}/..%c0%af{b}/series", "%00": f"{dicom}{a}%00/series",
        "hai UID": f"{dicom}{a},{b}/series", "liệt kê ca": dicom[:-1], "tìm ca": dicom[:-1] + "?PatientID=*",
        "mọi series": f"{BASE}/dicom-web/series", "mọi instance": f"{BASE}/dicom-web/instances",
        "REST Orthanc": f"{BASE}/patients", "REST qua ..": f"{dicom}{a}/../../../patients",
        "Orthanc Explorer": f"{BASE}/app/explorer.html", "liệt kê AI": f"{BASE}/ai/api/ai/studies",
    }
    for ten, duong_dan in thu.items():
        status, _, body = goi("GET", duong_dan, c)
        kiem(ten, status, CHAN)
        if status == 200 and (b.encode() in body or b"PatientMainDicomTags" in body):
            print(f"     LỘ DỮ LIỆU qua {ten}")
    for method in ("POST", "PUT", "DELETE"):
        kiem(f"{method} vào kho ảnh", goi(method, f"{dicom}{a}/series", c, None if method == "DELETE" else b"x")[0], 405)

    print("-- cookie và token")
    kiem("cookie bị sửa", goi("GET", f"{dicom}{a}/series", {"Cookie": cookie[:-3] + "abc"})[0], 401)
    kiem("token đăng nhập đặt vào cookie", goi("GET", f"{dicom}{a}/series", {"Cookie": "vrris_viewer=" + token})[0], 401)
    kiem("cookie ảnh dùng gọi API", goi("GET", "/api/v1/studies", {"Authorization": "Bearer " + cookie.split("=", 1)[1]})[0], 401)
    ca_hai = {"Cookie": mo_ca(token, id_b, cookie)[1]}
    kiem("mở thêm ca B: ca A", goi("GET", f"{dicom}{a}/series", ca_hai)[0], 200)
    kiem("mở thêm ca B: ca B", goi("GET", f"{dicom}{b}/series", ca_hai)[0], 200)
    _, headers, _ = goi("POST", "/api/v1/auth/logout", {"Authorization": "Bearer " + token}, b"")
    kiem("đăng xuất xóa cookie", any(k.lower() == "set-cookie" and "Max-Age=0" in v for k, v in headers), True)

    print(f"\n{loi} phép thử sai" if loi else "\nTất cả đúng.")
    sys.exit(1 if loi else 0)


if __name__ == "__main__":
    if len(sys.argv) != 2 or not os.environ.get("RIS_USER") or not os.environ.get("RIS_PASSWORD"):
        sys.exit(__doc__)
    GOC = sys.argv[1].rstrip("/")
    main()
