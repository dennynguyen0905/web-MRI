#!/usr/bin/env python3
"""
Sinh migration V14: 50 bệnh nhân GIẢ bổ sung cho bộ dữ liệu demo của V13.

Chạy:   python database/tools/gen_seed_patients.py            # ghi lại V14 + in khối TypeScript
        python database/tools/gen_seed_patients.py --check    # chỉ kiểm tra V14 trong repo còn khớp script

Kết quả xác định (deterministic): cùng seed `RANDOM_SEED` + cùng V13 cho ra đúng từng byte như nhau.
V14 đã commit là nguồn sự thật cho DB; script này chỉ để tái tạo/kiểm tra và để chép sang
`Frontend/src/shared/api/mock/seed.ts` (khối TypeScript in ra stdout hoặc `--ts-out FILE`).

Quy tắc sinh: xem `doc/12-seed-data-va-kich-ban-demo.md` mục 3.2.5.
TOÀN BỘ LÀ DỮ LIỆU HƯ CẤU (AGENTS.md mục 3): họ tên là tổ hợp ngẫu nhiên, số điện thoại / BHXH
là số ngẫu nhiên đúng định dạng, số nhà bịa. Không lấy gì từ người thật.
"""
from __future__ import annotations

import argparse
import datetime as dt
import random
import re
import sys
from pathlib import Path

RANDOM_SEED = 20261211          # đổi số này = ra bộ dữ liệu khác; không đổi nếu muốn giữ V14 hiện có
COUNT = 50
REFERENCE_DATE = dt.date(2026, 12, 11)   # "hôm nay" khi sinh, để tính tuổi
CREATED_FROM = dt.datetime(2026, 12, 6, 8, 0, 0)
CREATED_TO = dt.datetime(2026, 12, 10, 17, 0, 0)

ROOT = Path(__file__).resolve().parents[2]
V13 = ROOT / "database" / "migrations" / "V13__reseed_vietnamese_demo_data.sql"
V14 = ROOT / "database" / "migrations" / "V14__seed_more_patients.sql"

# ---------------------------------------------------------------- họ tên
SURNAMES = [
    ("Nguyễn", 30), ("Trần", 11), ("Lê", 9), ("Phạm", 7), ("Hoàng", 4), ("Huỳnh", 4), ("Phan", 4),
    ("Vũ", 4), ("Võ", 4), ("Đặng", 3), ("Bùi", 3), ("Đỗ", 3), ("Hồ", 2), ("Ngô", 2), ("Dương", 2),
    ("Lý", 1), ("Đinh", 1), ("Trịnh", 1), ("Lương", 1), ("Tô", 1), ("Hà", 1), ("Chu", 1), ("Thái", 1),
]
MALE_MIDDLE = [("Văn", 12), ("Minh", 5), ("Quốc", 3), ("Đức", 3), ("Hữu", 3), ("Công", 2), ("Anh", 2),
               ("Thanh", 2), ("Xuân", 2), ("Gia", 1), ("Quang", 2), ("Ngọc", 1)]
MALE_GIVEN = ["Hùng", "Dũng", "Nam", "Long", "Phong", "Sơn", "Tuấn", "Thắng", "Hải", "Hiếu", "Khoa", "Bình",
              "Trung", "Đạt", "Kiên", "Quân", "Việt", "Cường", "Huy", "Tài", "Lộc", "Phúc", "Nghĩa", "Toàn",
              "Thịnh", "Hậu", "Khải", "Vinh", "Tùng", "Lâm", "Đông", "Duy", "Khánh", "Bảo", "Thành", "Tâm"]
FEMALE_EXTRA = ["Thu", "Ngọc", "Kim", "Thanh", "Mỹ", "Bích", "Phương", "Hồng", "Diễm", "Cẩm", "Yến", "Thùy",
                "Quỳnh", "Hoài", "Như", "Bảo", "Minh", "Khánh", "Diệu", "Tuyết"]
FEMALE_GIVEN = ["Lan", "Hoa", "Mai", "Hương", "Linh", "Trang", "Nhung", "Hạnh", "Thảo", "Anh", "Huyền", "Loan",
                "Liên", "Oanh", "Dung", "Hằng", "Nga", "Hiền", "Vân", "Nhi", "Tâm", "Ly", "Thủy", "Chi",
                "Quyên", "Giang", "Trinh", "Uyên", "Xuân", "Lệ", "Hà", "Ngân", "Châu", "Diệp", "Vy", "Ánh"]

# ---------------------------------------------------------------- địa chỉ
# (mã tỉnh trong BHXH, trọng số, tên hiển thị cuối địa chỉ, [(đường, phường, quận/huyện-thêm)], nông thôn, chung cư)
# Số nhà / ngõ là bịa; đường + phường là địa danh có thật nhưng KHÔNG đảm bảo khớp từng cặp ngoài đời.
HN, HCM = "Hà Nội", "TP. Hồ Chí Minh"
PROVINCES = [
    ("01", 30, HN, [
        ("Xuân Thủy", "phường Dịch Vọng Hậu", "quận Cầu Giấy"), ("Cầu Giấy", "phường Quan Hoa", "quận Cầu Giấy"),
        ("Nguyễn Trãi", "phường Thượng Đình", "quận Thanh Xuân"), ("Khuất Duy Tiến", "phường Nhân Chính", "quận Thanh Xuân"),
        ("Láng", "phường Láng Thượng", "quận Đống Đa"), ("Tây Sơn", "phường Quang Trung", "quận Đống Đa"),
        ("Bạch Mai", "phường Bạch Mai", "quận Hai Bà Trưng"), ("Minh Khai", "phường Minh Khai", "quận Hai Bà Trưng"),
        ("Lạc Long Quân", "phường Nghĩa Đô", "quận Cầu Giấy"), ("Quang Trung", "phường Quang Trung", "quận Hà Đông"),
        ("Nguyễn Văn Cừ", "phường Ngọc Lâm", "quận Long Biên"), ("Hồ Tùng Mậu", "phường Mai Dịch", "quận Cầu Giấy"),
        ("Trần Duy Hưng", "phường Trung Hòa", "quận Cầu Giấy"), ("Giải Phóng", "phường Phương Mai", "quận Đống Đa"),
        ("Hoàng Hoa Thám", "phường Vĩnh Phúc", "quận Ba Đình"),
    ], [("Xóm", "xã Tiền Phong", "huyện Thường Tín"), ("Xóm", "xã Đông La", "huyện Hoài Đức")],
     ["Căn hộ {a}, chung cư Hapulico Complex, đường Nguyễn Huy Tưởng, phường Thanh Xuân Trung, quận Thanh Xuân"]),
    ("79", 28, HCM, [
        ("Lê Văn Sỹ", "phường 14", "quận 3"), ("Nguyễn Thị Minh Khai", "phường Bến Thành", "quận 1"),
        ("Cách Mạng Tháng Tám", "phường 10", "quận 3"), ("Lý Thường Kiệt", "phường 7", "quận Tân Bình"),
        ("Nguyễn Oanh", "phường 17", "quận Gò Vấp"), ("Phan Văn Trị", "phường 12", "quận Bình Thạnh"),
        ("Võ Văn Ngân", "phường Linh Chiểu", "thành phố Thủ Đức"), ("Hoàng Văn Thụ", "phường 4", "quận Tân Bình"),
        ("Nguyễn Văn Linh", "phường Tân Phong", "quận 7"), ("Lê Quang Định", "phường 14", "quận Bình Thạnh"),
        ("Quang Trung", "phường 10", "quận Gò Vấp"), ("Tô Hiến Thành", "phường 15", "quận 10"),
    ], [], ["Căn hộ {a}, chung cư Sunrise City, đường Nguyễn Hữu Thọ, phường Tân Hưng, quận 7"]),
    ("48", 8, "Đà Nẵng", [
        ("Hoàng Diệu", "phường Hải Châu 1", "quận Hải Châu"), ("Nguyễn Văn Linh", "phường Nam Dương", "quận Hải Châu"),
        ("Ông Ích Khiêm", "phường Thuận Phước", "quận Hải Châu"), ("Ngô Quyền", "phường An Hải Bắc", "quận Sơn Trà"),
        ("Điện Biên Phủ", "phường Chính Gián", "quận Thanh Khê"),
    ], [], []),
    ("31", 6, "Hải Phòng", [
        ("Lạch Tray", "phường Lạch Tray", "quận Ngô Quyền"), ("Hoàng Văn Thụ", "phường Minh Khai", "quận Hồng Bàng"),
        ("Trần Nguyên Hãn", "phường Trần Nguyên Hãn", "quận Lê Chân"), ("Nguyễn Văn Linh", "phường Niệm Nghĩa", "quận Lê Chân"),
    ], [], []),
    ("92", 6, "Cần Thơ", [
        ("Mậu Thân", "phường An Hòa", "quận Ninh Kiều"), ("30 Tháng 4", "phường Xuân Khánh", "quận Ninh Kiều"),
        ("Nguyễn Văn Cừ", "phường An Khánh", "quận Ninh Kiều"), ("Trần Hưng Đạo", "phường An Nghiệp", "quận Ninh Kiều"),
    ], [("Thôn", "xã Mỹ Khánh", "huyện Phong Điền")], []),
    ("46", 4, "thành phố Huế", [
        ("Phan Chu Trinh", "phường Phú Hội", None), ("Lê Lợi", "phường Vĩnh Ninh", None), ("Hùng Vương", "phường Phú Nhuận", None),
    ], [], []),
    ("56", 4, "thành phố Nha Trang, tỉnh Khánh Hòa", [
        ("Trần Phú", "phường Lộc Thọ", None), ("Thống Nhất", "phường Phương Sài", None), ("Lê Hồng Phong", "phường Phước Hòa", None),
    ], [("Thôn", "xã Vĩnh Phương", "thành phố Nha Trang")], []),
    ("75", 4, "tỉnh Đồng Nai", [
        ("Phạm Văn Thuận", "phường Tam Hiệp", "thành phố Biên Hòa"), ("Đồng Khởi", "phường Tân Phong", "thành phố Biên Hòa"),
        ("Nguyễn Ái Quốc", "phường Trảng Dài", "thành phố Biên Hòa"),
    ], [("Thôn", "xã Long Thọ", "huyện Nhơn Trạch")], []),
    ("38", 4, "thành phố Thanh Hóa, tỉnh Thanh Hóa", [
        ("Lê Hoàn", "phường Điện Biên", None), ("Trần Phú", "phường Ba Đình", None), ("Quang Trung", "phường Ngọc Trạo", None),
    ], [], []),
    ("40", 3, "thành phố Vinh, tỉnh Nghệ An", [
        ("Lê Mao", "phường Lê Mao", None), ("Quang Trung", "phường Quang Trung", None), ("Nguyễn Sỹ Sách", "phường Hưng Dũng", None),
    ], [("Xóm", "xã Nghi Phong", "huyện Nghi Lộc")], []),
    ("30", 3, "thành phố Hải Dương, tỉnh Hải Dương", [
        ("Nguyễn Lương Bằng", "phường Thanh Bình", None), ("Quang Trung", "phường Quang Trung", None),
        ("Điện Biên Phủ", "phường Bình Hàn", None),
    ], [("Xóm", "xã Cẩm Điền", "huyện Cẩm Giàng")], []),
    ("74", 3, "thành phố Thủ Dầu Một, tỉnh Bình Dương", [
        ("Yersin", "phường Phú Cường", None), ("30 Tháng 4", "phường Chánh Nghĩa", None), ("Huỳnh Văn Lũy", "phường Phú Hòa", None),
    ], [("Khu phố", "phường An Tây", "thị xã Bến Cát")], []),
]
# Đầu số di động Việt Nam hợp lệ (3 chữ số đầu)
PHONE_PREFIXES = ["032", "033", "034", "035", "036", "037", "038", "039", "070", "076", "077", "078", "079",
                  "081", "082", "083", "084", "085", "086", "088", "089", "090", "091", "093", "094",
                  "096", "097", "098", "099"]
BHXH_GROUPS = ["HT", "GD", "HC", "DN", "CN"]


def wchoice(rng: random.Random, pairs):
    total = sum(w for _, w in pairs)
    x = rng.random() * total
    for v, w in pairs:
        x -= w
        if x < 0:
            return v
    return pairs[-1][0]


# ---------------------------------------------------------------- đọc V13 để không trùng
def read_existing():
    text = V13.read_text(encoding="utf-8")
    block = text.split("INSERT INTO patient", 1)[1].split(";", 1)[0]
    rows = re.findall(
        r"\((\d+), '(BN\d+)', '([^']+)', (NULL|'[\d-]+'), '\w+', '\w', (NULL|'\w+'), (NULL|'\d+'), ", block)
    if len(rows) < 33:
        sys.exit(f"Chỉ đọc được {len(rows)} bệnh nhân từ V13 (kỳ vọng >= 33) — định dạng file đổi?")
    ids = [int(r[0]) for r in rows]
    return {
        "max_id": max(ids),
        "last_code": max(int(r[1][2:]) for r in rows),
        "names": {r[2] for r in rows},
        "bhxh": {r[4].strip("'") for r in rows if r[4] != "NULL"},
        "phones": {r[5].strip("'") for r in rows if r[5] != "NULL"},
    }


def make_name(rng, gender):
    surname = wchoice(rng, SURNAMES)
    if gender == "M":
        return f"{surname} {wchoice(rng, MALE_MIDDLE)} {rng.choice(MALE_GIVEN)}"
    given = rng.choice(FEMALE_GIVEN)
    if rng.random() < 0.45:
        extra = rng.choice([e for e in FEMALE_EXTRA if e != given])
        return f"{surname} Thị {extra} {given}"
    return f"{surname} Thị {given}"


def make_dob(rng):
    r = rng.random()
    if r < 0.08:
        age = rng.randint(1, 17)
    elif r < 0.60:
        age = rng.randint(18, 59)
    else:
        age = rng.randint(60, 88)
    year = REFERENCE_DATE.year - age
    start, end = dt.date(year, 1, 1), dt.date(year, 12, 31)
    day = start + dt.timedelta(days=rng.randrange((end - start).days + 1))
    if day >= REFERENCE_DATE:                 # tránh ngày sinh trong tương lai
        day = dt.date(year, 1, 1) + dt.timedelta(days=rng.randrange(180))
    return day


def make_address(rng, province):
    code, _, tail, streets, rural, apartments = province
    r = rng.random()
    if rural and r < 0.18:
        prefix, commune, district = rng.choice(rural)
        parts = [f"{prefix} {rng.randint(1, 9)}", commune] + ([district] if district else [])
        # địa chỉ nông thôn kết thúc bằng cấp tỉnh (không dính "thành phố Vinh"... của địa chỉ thành thị)
        return ", ".join(parts + [tail.split(", ")[-1]])
    if apartments and r < 0.30:
        block = rng.choice("ABCD")
        a = f"{block}{rng.randint(3, 25):02d}{rng.randint(1, 12):02d}"
        return apartments[0].format(a=a) + f", {tail}"
    street, ward, district = rng.choice(streets)
    area = [ward] + ([district] if district else [])
    k = rng.random()
    if k < 0.55:
        head = f"Số {rng.randint(2, 320)} đường {street}"
    elif k < 0.80:
        head = f"Số {rng.randint(1, 60)} ngõ {rng.randint(3, 240)} đường {street}"
    else:
        head = f"{rng.randint(10, 300)}/{rng.randint(1, 40)} đường {street}"
    return ", ".join([head] + area + [tail])


def generate():
    ex = read_existing()
    rng = random.Random(RANDOM_SEED)
    genders = ["M"] * (COUNT // 2) + ["F"] * (COUNT - COUNT // 2)
    rng.shuffle(genders)
    names, phones, bhxh = set(ex["names"]), set(ex["phones"]), set(ex["bhxh"])
    code = ex["last_code"]
    span = int((CREATED_TO - CREATED_FROM).total_seconds())
    created = sorted(CREATED_FROM + dt.timedelta(seconds=rng.randrange(0, span, 600)) for _ in range(COUNT))
    out = []
    for i in range(COUNT):
        gender = genders[i]
        name = make_name(rng, gender)
        while name in names:
            name = make_name(rng, gender)
        names.add(name)

        code += rng.randint(1, 62)
        dob = make_dob(rng)
        age = REFERENCE_DATE.year - dob.year

        province = wchoice(rng, [(p, p[1]) for p in PROVINCES])
        if age < 18:
            group, level = "GD", rng.choice("234")
        elif age >= 60 and rng.random() < 0.7:
            group, level = "HT", rng.choice("234")
        else:
            group = rng.choice(BHXH_GROUPS)
            level = rng.choice("34" if group == "CN" else "234")
        while True:
            number = f"{group}{level}{province[0]}{rng.randrange(10**10):010d}"
            if number not in bhxh:
                bhxh.add(number)
                break
        while True:
            phone = rng.choice(PHONE_PREFIXES) + f"{rng.randrange(10**7):07d}"
            if phone not in phones:
                phones.add(phone)
                break
        out.append({
            "id": ex["max_id"] + 1 + i, "code": f"BN{code}", "name": name, "dob": dob.isoformat(),
            "gender": gender, "bhxh": number, "phone": phone, "address": make_address(rng, province),
            "created": created[i].strftime("%Y-%m-%d %H:%M:%S"),
        })
    return ex, out


def sql_text(ex, rows):
    q = lambda s: "'" + s.replace("\\", "\\\\").replace("'", "''") + "'"
    lines = [
        "-- V14: THÊM 50 BỆNH NHÂN GIẢ (2026-12-11). TOÀN BỘ LÀ DỮ LIỆU HƯ CẤU.",
        "--   * Họ tên là tổ hợp ngẫu nhiên; số điện thoại, số BHXH, mã bệnh nhân do máy sinh ngẫu nhiên đúng định dạng;",
        "--     số nhà là bịa. KHÔNG thuộc người thật nào (README mục 0, AGENTS.md mục 3).",
        f"--   * id {rows[0]['id']}-{rows[-1]['id']}, mã BN nối tiếp dãy của V13 (sau BN{ex['last_code']}). Đủ thông tin:",
        "--     ngày sinh đủ ngày (dob_precision = DAY), BHXH, số điện thoại, địa chỉ đều có giá trị.",
        "--   * CHỈ thêm bảng patient — chưa có chỉ định / ca chụp nên chưa hiện ở worklist. Không đụng bảng nào khác,",
        "--     không đụng dữ liệu V13.",
        "--   * Sinh bằng database/tools/gen_seed_patients.py (seed ngẫu nhiên cố định) — chạy lại với `--check` để",
        "--     kiểm file này còn khớp script. Phải khớp với Frontend/src/shared/api/mock/seed.ts (PATIENTS).",
        "--   * Test backend KHÔNG chạy file này (support.SchemaMigrationsAfterSeedConfig.SEED_VERSIONS có 14).",
        "",
        "INSERT INTO patient (id, patient_code, full_name, date_of_birth, dob_precision, gender, social_insurance_no, phone, address, created_at, updated_at, created_by) VALUES",
    ]
    body = []
    for r in rows:
        body.append(f"    ({r['id']}, {q(r['code'])}, {q(r['name'])}, {q(r['dob'])}, 'DAY', {q(r['gender'])}, "
                    f"{q(r['bhxh'])}, {q(r['phone'])}, {q(r['address'])}, {q(r['created'])}, {q(r['created'])}, 'ktv')")
    return "\n".join(lines) + "\n" + ",\n".join(body) + ";\n"


def ts_text(rows):
    q = lambda s: "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"
    return "".join(
        f"  {{ id: {r['id']}, patient_code: {q(r['code'])}, his_patient_id: null, full_name: {q(r['name'])}, "
        f"date_of_birth: {q(r['dob'])}, dob_precision: 'DAY', gender: {q(r['gender'])}, "
        f"social_insurance_no: {q(r['bhxh'])}, phone: {q(r['phone'])}, address: {q(r['address'])}, "
        f"health_check_code: null }},\n" for r in rows)


def main():
    # Console Windows mặc định cp1252 không in được tiếng Việt.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true", help="không ghi gì; thoát mã 1 nếu V14 trong repo lệch script")
    ap.add_argument("--ts-out", help="ghi khối TypeScript (các dòng PATIENTS mới) ra file này")
    args = ap.parse_args()

    ex, rows = generate()
    sql = sql_text(ex, rows)
    if args.check:
        if not V14.exists() or V14.read_text(encoding="utf-8") != sql:
            print("V14 KHÔNG khớp script (hoặc chưa có).", file=sys.stderr)
            return 1
        print(f"OK: V14 khớp script ({len(rows)} bệnh nhân).")
        return 0
    with open(V14, "w", encoding="utf-8", newline="\n") as f:
        f.write(sql)
    print(f"Đã ghi {V14.relative_to(ROOT)} ({len(rows)} bệnh nhân, id {rows[0]['id']}-{rows[-1]['id']}).", file=sys.stderr)
    ts = ts_text(rows)
    if args.ts_out:
        with open(args.ts_out, "w", encoding="utf-8", newline="\n") as f:
            f.write(ts)
    else:
        sys.stdout.buffer.write(ts.encode("utf-8"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
