#!/usr/bin/env python3
"""
Sinh V16__seed_exam_history.sql + khối TypeScript cho Frontend mock từ MỘT bộ dữ liệu duy nhất.

Mục đích: cho 10 bệnh nhân đã có trên worklist một LỊCH SỬ KHÁM CŨ (1-3 lần khám trước lần hiện tại, nội dung hơi
khác lần hiện tại) để màn "Lịch sử khám" (IN-27, GET /patients/{id}/timeline) có dữ liệu để xem.

TOÀN BỘ LÀ DỮ LIỆU HƯ CẤU. Không dùng dữ liệu bệnh nhân thật (AGENTS.md mục 3).

Cách dùng (từ thư mục gốc repo):
    python database/tools/gen_seed_history.py            # ghi V16
    python database/tools/gen_seed_history.py --ts <file> # ghi thêm khối TypeScript cho seed.ts
    python database/tools/gen_seed_history.py --check    # thoát 1 nếu V16 trong repo lệch với script

Ba nơi phải khớp nhau (doc/12 mục 3.2.1): migration V16, Frontend/src/shared/api/mock/seed.ts (dán khối
.ts sinh ra, xem hàm patch_seed_ts) — his-orders.json KHÔNG đổi vì đây là lần khám đã xong, không có phía HIS.

Quy ước id (nối tiếp V13/V14): imaging_order từ 34, study từ 37, report từ 20, study_status_history từ 123.
Người thao tác: 2 = bslamsang (chỉ định), 3 = ktv, 4/6 = BS CĐHA, 5/7 = BS duyệt.
"""
from __future__ import annotations

import json
import re
import sys
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT_SQL = ROOT / "database" / "migrations" / "V16__seed_exam_history.sql"
V13 = ROOT / "database" / "migrations" / "V13__reseed_vietnamese_demo_data.sql"

FIRST_ORDER_ID, FIRST_STUDY_ID, FIRST_REPORT_ID, FIRST_HISTORY_ID = 34, 37, 20, 123

DEPT_NAME = {6: "Cấp cứu", 7: "Nội tổng hợp", 8: "Ngoại tổng hợp"}
DEMO_DOCTOR = "BS. Lâm Sàng (demo)"  # = app_user.full_name của bslamsang: CLINICIAN này xem được lâm sàng (D34)

# service_item_id -> (device_id, kỹ thuật chuẩn)
SVC = {
    1: (1, "Chụp X-quang ngực thẳng tư thế đứng, hít vào tối đa."),
    2: (1, "Chụp X-quang cột sống thắt lưng thẳng và nghiêng."),
    3: (2, "Chụp CT sọ não không tiêm thuốc cản quang, độ dày lát cắt 5 mm."),
    4: (2, "Chụp CT ngực không tiêm thuốc cản quang, tái tạo cửa sổ phổi và trung thất."),
    5: (3, "Chụp MRI sọ não 1.5T các chuỗi xung T1, T2, FLAIR, DWI."),
    6: (4, "Siêu âm ổ bụng tổng quát, đầu dò convex 3,5 MHz."),
}


def ov(reason, history, past, allergy, bp, hr, temp, exam, dx, dept, plan, spo2=None):
    d = {
        "Lý do khám": reason,
        "Bệnh sử": history,
        "Tiền sử": past,
        "Dị ứng": allergy,
        "Huyết áp": bp,
        "Nhịp tim": hr,
        "Nhiệt độ": temp,
    }
    if spo2:
        d["SpO2"] = spo2
    d.update({"Khám lâm sàng": exam, "Chẩn đoán phiếu khám": dx, "Khoa khám": DEPT_NAME[dept], "Hướng xử trí": plan})
    return d


NO_ALLERGY = "Chưa ghi nhận dị ứng thuốc"


def study(svc, find, diag, concl, rec=None, tech=None):
    return {"svc": svc, "find": find, "diag": diag, "concl": concl, "rec": rec, "tech": tech or SVC[svc][1]}


# ---------------------------------------------------------------------------------------------------- dữ liệu
# Mỗi phần tử = một lần khám cũ (imaging_order) của bệnh nhân `pid`, kèm các ca chụp, báo cáo và dữ liệu lâm sàng.
# Sắp theo bệnh nhân rồi theo ngày TĂNG dần (id sinh theo thứ tự này).
ENCOUNTERS = [
    # ---- BN 1 Nguyễn Văn Hùng (lần hiện tại 29/10/2026: Cấp cứu, đau đầu cấp, tăng huyết áp, CT sọ não)
    dict(pid=1, at="2026-03-04 01:30", dept=7, doctor=DEMO_DOCTOR, cls="OUTPATIENT",
         dx="Đau tức ngực nhẹ, tăng huyết áp, khám tim mạch",
         studies=[study(1,
                        "Hai phế trường sáng đều, không thấy đám mờ khu trú. Bóng tim hơi to, chỉ số tim/lồng ngực khoảng 0,52. Cung động mạch chủ vôi hóa nhẹ. Góc sườn hoành hai bên nhọn. Khung xương lồng ngực không thấy tổn thương.",
                        "Bóng tim hơi to, vôi hóa cung động mạch chủ.",
                        "Bóng tim hơi to nhẹ, phổi chưa thấy tổn thương nhu mô.",
                        "Siêu âm tim và theo dõi huyết áp tại khoa tim mạch.")],
         ov=ov("Đau tức ngực nhẹ, kiểm tra huyết áp", "Đau tức vùng trước tim từng cơn ngắn khi gắng sức 2 tuần nay, nghỉ thì hết. Không khó thở, không ngất. Có tăng huyết áp nhưng uống thuốc không đều.",
              "Tăng huyết áp 10 năm. Chưa ghi nhận đái tháo đường.", NO_ALLERGY, "158/96 mmHg", "82 lần/phút", "36,7 °C",
              "Tim đều, không tiếng thổi. Phổi trong. Không phù chân.", "Đau tức ngực nhẹ, tăng huyết áp", 7,
              "X-quang ngực, điện tim, điều chỉnh thuốc hạ áp, hẹn tái khám sau 2 tuần.", "98%"),
         labs=[("Công thức máu: WBC 7,4 G/L; HGB 144 g/L", "Bình thường"), ("Cholesterol toàn phần: 6,3 mmol/L", "Tăng"),
               ("Glucose máu lúc đói: 5,5 mmol/L", "Bình thường")],
         drugs=[("Amlodipin 5 mg", 30, "viên"), ("Atorvastatin 20 mg", 30, "viên")], surgery=[]),
    dict(pid=1, at="2026-08-12 01:20", dept=7, doctor="BS.CKII Nguyễn Thị Thu Hà", cls="INPATIENT", room="203", bed="203.2",
         dx="Tăng huyết áp, chóng mặt, nghi thiếu máu não thoáng qua",
         studies=[study(3,
                        "Nhu mô não hai bán cầu không thấy vùng thay đổi tỷ trọng khu trú. Một ổ giảm tỷ trọng nhỏ, bờ rõ, kích thước khoảng 5 mm vùng nhân xám trung ương bên trái. Hệ thống não thất cân đối, không giãn. Đường giữa không lệch. Không thấy tụ máu nội sọ.",
                        "Ổ khuyết nhỏ hạch nền bên trái.",
                        "Ổ giảm tỷ trọng nhỏ vùng hạch nền trái, gợi ý ổ khuyết cũ, không có xuất huyết.",
                        "Kiểm soát huyết áp, cân nhắc MRI sọ não có DWI nếu triệu chứng thần kinh tái phát."),
                  study(1,
                        "Hai phế trường sáng đều, không thấy đám mờ. Bóng tim to nhẹ, chỉ số tim/lồng ngực khoảng 0,53. Cung động mạch chủ vôi hóa. Góc sườn hoành hai bên nhọn.",
                        "Bóng tim to nhẹ.", "Bóng tim to nhẹ, phổi chưa thấy tổn thương.", None)],
         ov=ov("Chóng mặt kèm huyết áp cao", "Chóng mặt xoay tròn từng cơn, kèm tê nhẹ tay trái khoảng 15 phút rồi tự hết, 2 ngày nay. Huyết áp đo tại nhà 170/100 mmHg.",
              "Tăng huyết áp 10 năm, đã khám tim mạch 3/2026 (bóng tim hơi to). Hút thuốc lá 20 năm.", NO_ALLERGY,
              "172/102 mmHg", "88 lần/phút", "36,8 °C", "Tỉnh, Glasgow 15. Không liệt khu trú, không rung giật nhãn cầu. Tim đều, phổi trong.",
              "Tăng huyết áp, chóng mặt, nghi thiếu máu não thoáng qua", 7,
              "Nhập khoa, chụp CT sọ não, hạ huyết áp từ từ, chống kết tập tiểu cầu, theo dõi thần kinh.", "97%"),
         labs=[("Công thức máu: WBC 8,0 G/L; HGB 141 g/L; PLT 228 G/L", "Bình thường"), ("Cholesterol toàn phần: 6,6 mmol/L", "Tăng"),
               ("LDL-Cholesterol: 4,3 mmol/L", "Tăng"), ("Creatinin: 96 µmol/L", "Bình thường"), ("Điện giải đồ: Na 138 / K 4,0 mmol/L", "Bình thường")],
         drugs=[("Amlodipin 5 mg", 30, "viên"), ("Aspirin 81 mg", 30, "viên"), ("Atorvastatin 20 mg", 30, "viên")], surgery=[]),

    # ---- BN 2 Lê Thị Hương (lần hiện tại 30/10/2026: nội trú, ho kéo dài nghi viêm phế quản, X-quang ngực)
    dict(pid=2, at="2026-07-20 02:00", dept=7, doctor="BS.CKII Nguyễn Thị Thu Hà", cls="OUTPATIENT",
         dx="Ho khan kéo dài 1 tháng, khó thở khi gắng sức, tiền sử hen phế quản",
         studies=[study(4,
                        "Tăng đậm mạng mạch và thành phế quản ở hai đáy phổi, một vài vùng kính mờ nhỏ rải rác. Không thấy nốt hay khối. Không tràn dịch màng phổi. Hạch trung thất không to. Khí quản và phế quản gốc thông.",
                        "Viêm phế quản, chưa thấy tổn thương nhu mô khu trú.",
                        "Dày thành phế quản hai đáy phổi, gợi ý viêm phế quản mạn trên nền hen.",
                        "Đo chức năng hô hấp, đối chiếu lâm sàng; chụp kiểm tra nếu triệu chứng không cải thiện sau điều trị.")],
         ov=ov("Ho khan kéo dài, khó thở khi gắng sức", "Ho khan từng đợt về đêm và sáng sớm, khò khè nhẹ, khó thở khi leo cầu thang. Dùng thuốc xịt cắt cơn 2 - 3 lần mỗi tuần.",
              "Hen phế quản nhẹ từ nhỏ. Dị ứng phấn hoa.", NO_ALLERGY, "122/76 mmHg", "88 lần/phút", "36,7 °C",
              "Ran rít, ran ngáy rải rác hai phế trường. Tim đều.", "Ho kéo dài, theo dõi hen phế quản", 7,
              "CT ngực, đo chức năng hô hấp, phối hợp thuốc kiểm soát hen.", "96%"),
         labs=[("Công thức máu: WBC 8,6 G/L; EOS 6%", "Bình thường"), ("CRP: 6 mg/L", "Bình thường")],
         drugs=[("Budesonid + Formoterol (bình xịt)", 1, "bình"), ("Montelukast 10 mg", 30, "viên")], surgery=[]),

    # ---- BN 3 Trần Quốc Thành (lần hiện tại 30/10/2026: nội trú, chóng mặt, tê yếu tay trái, theo dõi TIA)
    dict(pid=3, at="2026-05-22 03:10", dept=6, doctor="BS. Phạm Văn Đức", cls="OUTPATIENT",
         dx="Đau ngực trái thoáng qua, hồi hộp",
         studies=[study(1,
                        "Hai phế trường sáng đều, không thấy tổn thương nhu mô. Bóng tim không to. Cung động mạch chủ bình thường. Góc sườn hoành hai bên nhọn. Khung xương lồng ngực không thấy tổn thương.",
                        "Chưa phát hiện bất thường trên phim X-quang ngực thẳng.",
                        "Chưa thấy tổn thương tim phổi trên phim X-quang ngực thẳng.", None)],
         ov=ov("Đau ngực trái thoáng qua", "Đau nhói ngực trái 1 - 2 phút, vài lần trong tuần, không liên quan gắng sức, kèm hồi hộp. Không khó thở, không ngất.",
              "Rối loạn lipid máu, hút thuốc lá 15 năm.", NO_ALLERGY, "136/88 mmHg", "92 lần/phút", "36,8 °C",
              "Tim đều, không tiếng thổi. Phổi trong. Ấn thành ngực không đau.", "Đau ngực trái thoáng qua, hồi hộp", 6,
              "Điện tim, X-quang ngực, men tim; hướng dẫn bỏ thuốc lá, hẹn tái khám.", "98%"),
         labs=[("Troponin I: 0,01 ng/mL", "Bình thường"), ("Công thức máu: WBC 7,9 G/L; HGB 152 g/L", "Bình thường"),
               ("Cholesterol toàn phần: 6,4 mmol/L", "Tăng")],
         drugs=[("Atorvastatin 20 mg", 30, "viên")], surgery=[]),
    dict(pid=3, at="2026-09-10 02:30", dept=7, doctor="BS. Trần Quốc Bảo", cls="OUTPATIENT",
         dx="Đau đầu, chóng mặt, rối loạn lipid máu",
         studies=[study(3,
                        "Nhu mô não hai bán cầu và tiểu não không thấy vùng thay đổi tỷ trọng khu trú. Hệ thống não thất cân đối, không giãn. Đường giữa không lệch. Không thấy tụ máu nội sọ. Các xoang cạnh mũi chụp được không có dịch.",
                        "Chưa phát hiện bất thường trên CT sọ não không tiêm thuốc.",
                        "Chưa thấy tổn thương nhu mô não và xuất huyết nội sọ.",
                        "Nếu chóng mặt tái diễn kèm triệu chứng thần kinh khu trú, chụp MRI/MRA sọ não.")],
         ov=ov("Đau đầu và chóng mặt tái diễn", "Đau đầu âm ỉ vùng chẩm, chóng mặt khi đổi tư thế, 2 tuần nay. Không buồn nôn, không yếu liệt.",
              "Rối loạn lipid máu, hút thuốc lá. Đã khám đau ngực 5/2026, không phát hiện bệnh tim.", NO_ALLERGY, "144/92 mmHg", "80 lần/phút", "36,6 °C",
              "Tỉnh, không dấu thần kinh khu trú. Nghiệm pháp Romberg âm tính.", "Đau đầu, chóng mặt, rối loạn lipid máu", 7,
              "CT sọ não loại trừ tổn thương, điều chỉnh mỡ máu, theo dõi huyết áp.", "98%"),
         labs=[("LDL-Cholesterol: 4,5 mmol/L", "Tăng"), ("Glucose máu lúc đói: 6,2 mmol/L", "Tăng"), ("Creatinin: 85 µmol/L", "Bình thường")],
         drugs=[("Atorvastatin 20 mg", 30, "viên"), ("Betahistin 16 mg", 30, "viên")], surgery=[]),

    # ---- BN 4 Phạm Thị Thu Hà (lần hiện tại 30/10/2026: Ngoại, đau hạ sườn phải theo dõi sỏi túi mật, siêu âm)
    dict(pid=4, at="2026-06-05 01:50", dept=7, doctor="BS. Trần Quốc Bảo", cls="OUTPATIENT",
         dx="Khám sức khỏe định kỳ, đầy bụng thỉnh thoảng",
         studies=[study(6,
                        "Gan kích thước bình thường, cấu trúc echo đồng nhất. Túi mật căng vừa, thành mỏng, lòng không có sỏi. Đường mật trong và ngoài gan không giãn, ống mật chủ 4 mm. Tụy, lách, hai thận không thấy bất thường. Không có dịch tự do ổ bụng.",
                        "Chưa phát hiện bất thường trên siêu âm ổ bụng.", "Siêu âm ổ bụng chưa thấy bất thường.", None)],
         ov=ov("Khám sức khỏe định kỳ", "Thỉnh thoảng đầy bụng sau ăn, không đau, không sụt cân. Đại tiện bình thường.",
              "Không có bệnh mạn tính.", NO_ALLERGY, "110/70 mmHg", "76 lần/phút", "36,6 °C",
              "Bụng mềm, không đau, gan lách không sờ thấy.", "Khám sức khỏe định kỳ", 7,
              "Siêu âm ổ bụng, xét nghiệm cơ bản, tư vấn ăn uống.", "99%"),
         labs=[("Công thức máu: WBC 6,8 G/L; HGB 131 g/L", "Bình thường"), ("AST: 24 U/L; ALT: 22 U/L", "Bình thường"),
               ("Glucose máu lúc đói: 5,0 mmol/L", "Bình thường")],
         drugs=[], surgery=[]),
    dict(pid=4, at="2026-09-18 02:30", dept=8, doctor=DEMO_DOCTOR, cls="OUTPATIENT",
         dx="Đau thượng vị, đầy bụng sau ăn nhiều dầu mỡ",
         studies=[study(6,
                        "Gan kích thước bình thường, cấu trúc echo đồng nhất. Túi mật kích thước 85 x 38 mm, thành dày 3 mm, lòng có bùn mật, chưa thấy sỏi rõ. Đường mật trong và ngoài gan không giãn, ống mật chủ 5 mm. Tụy, lách, hai thận không thấy bất thường.",
                        "Bùn túi mật, thành túi mật dày nhẹ.",
                        "Bùn túi mật, chưa thấy sỏi; thành túi mật dày nhẹ 3 mm.",
                        "Ăn giảm mỡ, siêu âm kiểm tra lại sau 4 - 6 tuần hoặc khi đau tăng.")],
         ov=ov("Đau thượng vị, đầy bụng", "Đau âm ỉ thượng vị lan hạ sườn phải sau bữa ăn nhiều dầu mỡ, đầy bụng, ợ hơi, kéo dài 10 ngày. Không sốt, không vàng da.",
              "Siêu âm bụng 6/2026 bình thường. Không phẫu thuật vùng bụng.", NO_ALLERGY, "112/72 mmHg", "78 lần/phút", "36,7 °C",
              "Bụng mềm, ấn đau nhẹ thượng vị và hạ sườn phải, Murphy âm tính.", "Đau thượng vị, đầy bụng sau ăn nhiều dầu mỡ", 8,
              "Siêu âm ổ bụng, thuốc giảm co thắt và ức chế tiết acid, hẹn tái khám.", "99%"),
         labs=[("AST: 29 U/L; ALT: 31 U/L", "Bình thường"), ("Bilirubin toàn phần: 12 µmol/L", "Bình thường"), ("Amylase máu: 68 U/L", "Bình thường")],
         drugs=[("Drotaverin 40 mg", 20, "viên"), ("Omeprazol 20 mg", 14, "viên")], surgery=[]),

    # ---- BN 5 Hoàng Văn Nam (lần hiện tại 31/10/2026: Ngoại, đau thắt lưng, X-quang cột sống thắt lưng)
    dict(pid=5, at="2026-04-17 02:40", dept=7, doctor="BS. Trần Quốc Bảo", cls="OUTPATIENT",
         dx="Tức ngực nhẹ khi làm việc nặng, khám sức khỏe",
         studies=[study(1,
                        "Hai phế trường sáng đều, không thấy đám mờ. Rốn phổi hai bên không đậm. Bóng tim không to. Cung động mạch chủ bình thường. Khung xương lồng ngực không thấy tổn thương.",
                        "Chưa phát hiện bất thường trên phim X-quang ngực thẳng.", "Chưa thấy tổn thương tim phổi trên phim X-quang ngực thẳng.", None)],
         ov=ov("Tức ngực nhẹ khi làm việc nặng", "Thỉnh thoảng tức ngực khi khiêng vác nặng, nghỉ vài phút thì hết. Không khó thở, không ho.",
              "Làm nghề xây dựng, hút thuốc lá. Không có bệnh mạn tính.", NO_ALLERGY, "125/80 mmHg", "74 lần/phút", "36,6 °C",
              "Tim đều, phổi trong, ấn thành ngực không đau.", "Tức ngực nhẹ, khám sức khỏe", 7,
              "X-quang ngực, điện tim; khuyên bỏ thuốc lá.", "99%"),
         labs=[("Công thức máu: WBC 7,1 G/L; HGB 150 g/L", "Bình thường"), ("Glucose máu lúc đói: 5,2 mmol/L", "Bình thường")],
         drugs=[], surgery=[]),
    dict(pid=5, at="2026-08-30 00:50", dept=6, doctor="BS.CKI Hoàng Minh Quân", cls="OUTPATIENT",
         dx="Đau đầu sau va chạm nhẹ tại nơi làm việc",
         studies=[study(3,
                        "Nhu mô não hai bán cầu và tiểu não không thấy vùng thay đổi tỷ trọng khu trú. Hệ thống não thất cân đối, không giãn. Đường giữa không lệch. Không thấy tụ máu nội sọ. Xương sọ không thấy đường vỡ.",
                        "Chưa phát hiện tổn thương nội sọ và xương sọ.", "Không thấy xuất huyết nội sọ hay vỡ xương sọ.",
                        "Theo dõi thần kinh tại nhà, quay lại ngay nếu nôn nhiều, lơ mơ hoặc đau đầu tăng.")],
         ov=ov("Đau đầu sau va chạm", "Bị thanh sắt va nhẹ vào vùng trán, không mất ý thức, sau đó đau đầu và choáng nhẹ. Không nôn.",
              "Chưa ghi nhận bệnh lý đáng kể.", NO_ALLERGY, "128/82 mmHg", "84 lần/phút", "36,8 °C",
              "Tỉnh, Glasgow 15. Vết trầy da trán 2 cm, không chảy máu. Đồng tử đều, phản xạ ánh sáng tốt.", "Đau đầu sau va chạm nhẹ", 6,
              "CT sọ não loại trừ tổn thương, theo dõi 24 giờ, thuốc giảm đau.", "99%"),
         labs=[("Công thức máu: WBC 9,0 G/L; HGB 148 g/L; PLT 240 G/L", "Bình thường")],
         drugs=[("Paracetamol 500 mg", 10, "viên")], surgery=[]),

    # ---- BN 6 Vũ Thị Mai (lần hiện tại 31/10/2026: Nội, khó thở theo dõi tổn thương phổi, CT ngực)
    dict(pid=6, at="2026-02-25 02:20", dept=7, doctor="ThS.BS Lê Thị Kim Ngân", cls="OUTPATIENT",
         dx="Khám sức khỏe định kỳ",
         studies=[study(1,
                        "Hai phế trường sáng đều, không thấy đám mờ. Rốn phổi hai bên không đậm. Bóng tim không to. Góc sườn hoành hai bên nhọn. Khung xương lồng ngực không thấy tổn thương.",
                        "Chưa phát hiện bất thường trên phim X-quang ngực thẳng.", "Phổi và tim chưa thấy bất thường.", None)],
         ov=ov("Khám sức khỏe định kỳ", "Không có triệu chứng. Khám theo lịch của cơ quan.", "Không có bệnh mạn tính.", NO_ALLERGY,
              "118/74 mmHg", "72 lần/phút", "36,6 °C", "Tim đều, phổi trong, bụng mềm.", "Khám sức khỏe định kỳ", 7,
              "X-quang ngực, xét nghiệm cơ bản, hẹn khám lại sau 12 tháng.", "99%"),
         labs=[("Công thức máu: WBC 6,5 G/L; HGB 128 g/L", "Bình thường"), ("Glucose máu lúc đói: 5,1 mmol/L", "Bình thường")],
         drugs=[], surgery=[]),
    dict(pid=6, at="2026-06-08 01:40", dept=7, doctor="ThS.BS Lê Thị Kim Ngân", cls="OUTPATIENT",
         dx="Ho kéo dài sau đợt cúm",
         studies=[study(1,
                        "Tăng đậm nhẹ mạng mạch quanh rốn phổi hai bên. Chưa thấy đám mờ đông đặc khu trú. Góc sườn hoành hai bên nhọn. Bóng tim không to.",
                        "Gợi ý viêm phế quản.", "Tăng đậm mạng mạch quanh rốn phổi hai bên, gợi ý viêm phế quản nhẹ.",
                        "Đối chiếu lâm sàng; chụp kiểm tra nếu còn triệu chứng sau 3 - 4 tuần.")],
         ov=ov("Ho kéo dài sau đợt cúm", "Ho có đờm trong, kéo dài 3 tuần sau đợt cúm, tăng về đêm. Không sốt, không khó thở.",
              "Khám sức khỏe 2/2026 bình thường. Không hút thuốc lá.", NO_ALLERGY, "116/72 mmHg", "84 lần/phút", "36,9 °C",
              "Ran ngáy rải rác hai phế trường. Tim đều.", "Ho kéo dài sau đợt cúm", 7,
              "X-quang ngực, thuốc long đờm, hẹn tái khám sau 2 tuần.", "97%"),
         labs=[("Công thức máu: WBC 9,6 G/L", "Bình thường"), ("CRP: 14 mg/L", "Tăng")],
         drugs=[("Acetylcystein 200 mg", 21, "gói"), ("Amoxicillin + Acid clavulanic 625 mg", 14, "viên")], surgery=[]),

    # ---- BN 12 Nguyễn Đức Thịnh (lần hiện tại 13/11/2026: nội trú Ngoại, đau thắt lưng, theo dõi thoái hóa / thoát vị)
    dict(pid=12, at="2026-01-19 03:00", dept=7, doctor="BS. Trần Quốc Bảo", cls="OUTPATIENT",
         dx="Đau thượng vị, tầm soát gan mật",
         studies=[study(6,
                        "Gan kích thước bình thường, tăng echo lan tỏa nhẹ, bờ đều. Túi mật không sỏi, thành mỏng. Đường mật không giãn. Tụy, lách, hai thận không thấy bất thường. Không có dịch tự do ổ bụng.",
                        "Gan nhiễm mỡ mức độ nhẹ.", "Gan nhiễm mỡ nhẹ, chưa thấy tổn thương khu trú.",
                        "Điều chỉnh chế độ ăn, giảm cân, kiểm tra men gan sau 3 tháng.")],
         ov=ov("Đau thượng vị âm ỉ, muốn tầm soát", "Đau âm ỉ thượng vị, đầy bụng, 2 tuần nay. Không nôn, không đi ngoài phân đen. Uống rượu bia ngày lễ.",
              "Thừa cân (BMI 27). Chưa ghi nhận đái tháo đường.", NO_ALLERGY, "132/84 mmHg", "78 lần/phút", "36,6 °C",
              "Bụng mềm, ấn đau nhẹ thượng vị, gan không to.", "Đau thượng vị, tầm soát gan mật", 7,
              "Siêu âm ổ bụng, men gan, thuốc ức chế tiết acid, tư vấn giảm cân.", "98%"),
         labs=[("AST: 46 U/L; ALT: 58 U/L", "Tăng"), ("Cholesterol toàn phần: 5,9 mmol/L", "Tăng"), ("Glucose máu lúc đói: 5,7 mmol/L", "Bình thường")],
         drugs=[("Omeprazol 20 mg", 14, "viên")], surgery=[]),
    dict(pid=12, at="2026-09-05 02:10", dept=8, doctor="BS. Đặng Thanh Tùng", cls="OUTPATIENT",
         dx="Đau thắt lưng mạn tính, lan xuống chân phải",
         studies=[study(2,
                        "Đường cong sinh lý cột sống thắt lưng giảm. Mọc gai xương bờ trước thân đốt L3 - L5. Khe đĩa đệm L4 - L5 hẹp nhẹ. Chiều cao thân đốt sống được bảo tồn, không thấy hình ảnh xẹp hay phá hủy xương.",
                        "Thoái hóa cột sống thắt lưng.", "Thoái hóa cột sống thắt lưng, hẹp nhẹ khe đĩa đệm L4 - L5.",
                        "Cân nhắc MRI cột sống thắt lưng nếu có dấu hiệu chèn ép rễ thần kinh.")],
         ov=ov("Đau thắt lưng lan xuống chân phải", "Đau thắt lưng âm ỉ 3 tháng, tăng khi ngồi lâu và cúi, lan xuống mông và mặt sau đùi phải, tê nhẹ cẳng chân.",
              "Làm việc văn phòng. Đã khám gan mật 1/2026 (gan nhiễm mỡ nhẹ).", NO_ALLERGY, "130/82 mmHg", "76 lần/phút", "36,6 °C",
              "Co cứng cơ cạnh sống thắt lưng, Lasègue (+) bên phải ở 60 độ. Phản xạ gân gót đều hai bên.", "Đau thắt lưng mạn tính, lan xuống chân phải", 8,
              "X-quang cột sống thắt lưng, thuốc giảm đau kháng viêm, vật lý trị liệu.", "98%"),
         labs=[("CRP: 4 mg/L", "Bình thường"), ("Công thức máu: WBC 7,0 G/L", "Bình thường")],
         drugs=[("Meloxicam 7,5 mg", 20, "viên"), ("Eperison 50 mg", 30, "viên")], surgery=[]),

    # ---- BN 15 Lâm Quốc Bảo (lần hiện tại 18/11/2026: nội trú Nội, viêm phổi)
    dict(pid=15, at="2026-04-11 01:30", dept=7, doctor="BS.CKII Nguyễn Thị Thu Hà", cls="OUTPATIENT",
         dx="Khám sức khỏe người cao tuổi",
         studies=[study(1,
                        "Hai phế trường sáng, tăng đậm nhẹ mạng mạch hai đáy. Bóng tim to nhẹ, chỉ số tim/lồng ngực khoảng 0,54. Cung động mạch chủ vôi hóa. Góc sườn hoành hai bên nhọn.",
                        "Bóng tim to nhẹ, vôi hóa cung động mạch chủ.", "Bóng tim to nhẹ ở người cao tuổi, phổi chưa thấy tổn thương khu trú.", None),
                  study(6,
                        "Gan kích thước bình thường, cấu trúc echo đồng nhất. Túi mật không sỏi. Tụy, lách không thấy bất thường. Thận phải và thận trái có vài nang vỏ nhỏ, nang lớn nhất 12 mm. Tuyến tiền liệt to nhẹ. Không có dịch tự do ổ bụng.",
                        "Nang thận hai bên, phì đại tuyến tiền liệt nhẹ.", "Nang vỏ thận hai bên kích thước nhỏ; tuyến tiền liệt to nhẹ.", None)],
         ov=ov("Khám sức khỏe định kỳ cho người cao tuổi", "Không triệu chứng đặc biệt, thỉnh thoảng đi tiểu đêm 2 lần, hơi mệt khi leo cầu thang.",
              "Tăng huyết áp, dùng thuốc đều. Hút thuốc lá lâu năm, đã bỏ 5 năm.", NO_ALLERGY, "138/84 mmHg", "76 lần/phút", "36,6 °C",
              "Tim đều, phổi thở êm. Bụng mềm.", "Khám sức khỏe người cao tuổi", 7,
              "X-quang ngực, siêu âm bụng, xét nghiệm cơ bản, hẹn tái khám.", "96%"),
         labs=[("Công thức máu: WBC 7,8 G/L; HGB 132 g/L", "Bình thường"), ("Creatinin: 104 µmol/L", "Tăng"), ("Glucose máu lúc đói: 5,8 mmol/L", "Bình thường")],
         drugs=[("Amlodipin 5 mg", 30, "viên")], surgery=[]),
    dict(pid=15, at="2026-10-02 02:10", dept=7, doctor="BS.CKII Nguyễn Thị Thu Hà", cls="OUTPATIENT",
         dx="Ho kéo dài, khó thở nhẹ",
         studies=[study(1,
                        "Tăng đậm mạng mạch quanh rốn phổi hai bên, thành phế quản dày. Chưa thấy đám mờ đông đặc khu trú. Góc sườn hoành hai bên nhọn. Bóng tim to nhẹ.",
                        "Gợi ý viêm phế quản.", "Tăng đậm mạng mạch quanh rốn phổi hai bên, gợi ý viêm phế quản; bóng tim to nhẹ như phim 4/2026.",
                        "Điều trị theo dõi; chụp lại sau 2 - 4 tuần nếu còn ho sốt.")],
         ov=ov("Ho kéo dài, khó thở nhẹ", "Ho có đờm vàng nhạt 10 ngày, khó thở nhẹ khi gắng sức, sốt nhẹ về chiều. Đã tự dùng thuốc ho không đỡ.",
              "Tăng huyết áp. Khám sức khỏe 4/2026: bóng tim to nhẹ, nang thận nhỏ.", NO_ALLERGY, "134/82 mmHg", "90 lần/phút", "37,6 °C",
              "Ran ngáy, ran ẩm rải rác hai đáy phổi. Tim đều.", "Ho kéo dài, khó thở nhẹ", 7,
              "X-quang ngực, xét nghiệm công thức máu và CRP, kháng sinh uống, hẹn tái khám.", "94%"),
         labs=[("Công thức máu: WBC 11,6 G/L; NEUT 74%", "Tăng"), ("CRP: 29 mg/L", "Tăng")],
         drugs=[("Amoxicillin + Acid clavulanic 625 mg", 14, "viên"), ("Acetylcystein 200 mg", 21, "gói")], surgery=[]),

    # ---- BN 19 Lương Thị Thúy Hằng (lần hiện tại 26/11/2026: nội trú Ngoại, theo dõi sau mổ, tràn dịch màng phổi)
    dict(pid=19, at="2026-03-02 02:00", dept=7, doctor="BS. Trần Quốc Bảo", cls="OUTPATIENT",
         dx="Khám sức khỏe định kỳ",
         studies=[study(6,
                        "Gan kích thước bình thường, cấu trúc echo đồng nhất. Túi mật không sỏi. Tụy, lách, hai thận không thấy bất thường. Tử cung và hai phần phụ trong giới hạn bình thường. Không có dịch tự do ổ bụng.",
                        "Chưa phát hiện bất thường trên siêu âm ổ bụng.", "Siêu âm ổ bụng chưa thấy bất thường.", None)],
         ov=ov("Khám sức khỏe định kỳ", "Không có triệu chứng. Khám theo chương trình tầm soát của cơ quan.", "Không có bệnh mạn tính.", NO_ALLERGY,
              "112/70 mmHg", "74 lần/phút", "36,6 °C", "Tim đều, phổi trong, bụng mềm.", "Khám sức khỏe định kỳ", 7,
              "Siêu âm ổ bụng, xét nghiệm cơ bản, hẹn khám lại sau 12 tháng.", "99%"),
         labs=[("Công thức máu: WBC 6,2 G/L; HGB 126 g/L", "Bình thường"), ("Glucose máu lúc đói: 4,9 mmol/L", "Bình thường")],
         drugs=[], surgery=[]),
    dict(pid=19, at="2026-11-06 02:30", dept=8, doctor="BS.CKI Vũ Đình Khải", cls="INPATIENT", room="302", bed="302.2",
         dx="Ho ra máu lẫn đờm, nghi u phổi trái",
         studies=[study(4,
                        "Khối đặc ở phân thùy đáy thùy dưới phổi trái, kích thước khoảng 32 x 28 mm, bờ tua gai, có hang nhỏ. Tràn dịch màng phổi trái lượng ít. Hạch trung thất cạnh khí quản và dưới carina kích thước tối đa 11 mm. Phổi phải không thấy nốt hay khối.",
                        "Khối thùy dưới phổi trái nghi ác tính, tràn dịch màng phổi trái lượng ít.",
                        "Khối thùy dưới phổi trái 32 mm, nghi u phổi nguyên phát kèm tràn dịch màng phổi trái ít.",
                        "Sinh thiết xác định mô bệnh học, đánh giá giai đoạn, hội chẩn lồng ngực - ung bướu.")],
         ov=ov("Ho ra máu lẫn đờm", "Ho kéo dài 5 tuần, 3 ngày nay ho ra đờm lẫn máu, đau tức ngực trái, sụt 4 kg trong 2 tháng. Không sốt.",
              "Siêu âm bụng 3/2026 bình thường. Không hút thuốc lá, có sống chung với người hút thuốc.", NO_ALLERGY, "118/72 mmHg", "92 lần/phút", "37,2 °C",
              "Rì rào phế nang giảm đáy phổi trái, gõ đục nhẹ. Không hạch ngoại vi.", "Ho ra máu lẫn đờm, nghi u phổi trái", 8,
              "Nhập khoa, CT ngực, nội soi phế quản sinh thiết, hội chẩn.", "94%"),
         labs=[("Công thức máu: WBC 10,2 G/L; HGB 108 g/L", "Giảm"), ("CRP: 41 mg/L", "Tăng"), ("CEA: 8,4 ng/mL", "Tăng")],
         drugs=[("Acid tranexamic 500 mg", 12, "viên"), ("Paracetamol 500 mg", 10, "viên")], surgery=[]),
    dict(pid=19, at="2026-11-14 01:00", dept=8, doctor="BS.CKI Vũ Đình Khải", cls="INPATIENT", room="302", bed="302.2",
         dx="Hậu phẫu ngày 4 cắt thùy dưới phổi trái, theo dõi dẫn lưu màng phổi",
         studies=[study(1,
                        "Mất thể tích phổi trái, đóng cọc kim loại khâu phổi vùng đáy trái. Ống dẫn lưu màng phổi trái đúng vị trí. Tràn dịch màng phổi trái lượng ít, không tràn khí. Phổi phải sáng, không tổn thương mới. Bóng tim không to.",
                        "Hình ảnh hậu phẫu cắt thùy dưới phổi trái, tràn dịch màng phổi trái ít.",
                        "Hình ảnh sau cắt thùy dưới phổi trái, dẫn lưu đúng vị trí, tràn dịch màng phổi trái lượng ít, không tràn khí.",
                        "Theo dõi lượng dịch dẫn lưu, chụp kiểm tra sau rút dẫn lưu.")],
         ov=ov("Theo dõi sau mổ ngày 4", "Phẫu thuật cắt thùy dưới phổi trái ngày 10/11/2026. Đau vết mổ mức vừa, ho ít, dịch dẫn lưu 120 ml/24 giờ, sốt nhẹ chiều.",
              "Ho ra máu và khối thùy dưới phổi trái 11/2026. Chưa ghi nhận bệnh lý khác.", NO_ALLERGY, "116/70 mmHg", "88 lần/phút", "37,4 °C",
              "Vết mổ khô, không tấy đỏ. Rì rào phế nang giảm nhẹ đáy trái. Dẫn lưu ra dịch vàng nhạt.", "Hậu phẫu cắt thùy dưới phổi trái ngày 4", 8,
              "Chụp X-quang ngực theo dõi, giảm đau, vật lý trị liệu hô hấp, rút dẫn lưu khi dịch dưới 50 ml/24 giờ.", "96%"),
         labs=[("Công thức máu: WBC 11,8 G/L; HGB 102 g/L", "Giảm"), ("CRP: 52 mg/L", "Tăng"), ("Albumin: 33 g/L", "Giảm")],
         drugs=[("Cefazolin 1 g", 12, "lọ"), ("Paracetamol 500 mg", 20, "viên"), ("Natri clorid 0,9% 500 ml", 4, "chai")],
         surgery=[("Phẫu thuật nội soi lồng ngực cắt thùy dưới phổi trái", "2026-11-10", "Gây mê nội khí quản, 3 lỗ trocar, đặt 1 dẫn lưu màng phổi trái. Mất máu ước tính 150 ml.")]),

    # ---- BN 21 Lý Văn Phúc (lần hiện tại 30/11/2026: nội trú Cấp cứu, nghi đột quỵ não cấp, CT sọ não)
    dict(pid=21, at="2026-02-09 02:00", dept=7, doctor="BS. Trần Quốc Bảo", cls="OUTPATIENT",
         dx="Đau đầu kéo dài, giảm trí nhớ nhẹ",
         studies=[study(5,
                        "Giãn nhẹ hệ thống rãnh cuốn não và não thất bên, phù hợp teo não do tuổi. Một vài ổ tăng tín hiệu nhỏ trên T2/FLAIR ở chất trắng dưới vỏ hai bên, không hạn chế khuếch tán. Không thấy ổ nhồi máu cấp, không có xuất huyết hay khối choán chỗ. Đường giữa không lệch.",
                        "Teo não nhẹ do tuổi, tổn thương chất trắng vi mạch.",
                        "Teo não nhẹ, tổn thương chất trắng dưới vỏ nhỏ rải rác, gợi ý bệnh lý vi mạch; không có nhồi máu cấp.",
                        "Kiểm soát huyết áp, mỡ máu; tái khám thần kinh sau 6 tháng.")],
         ov=ov("Đau đầu kéo dài, hay quên", "Đau đầu âm ỉ hai bên thái dương 1 tháng, hay quên việc vừa làm. Không yếu liệt, không co giật.",
              "Tăng huyết áp, rối loạn lipid máu, hút thuốc lá lâu năm.", NO_ALLERGY, "152/92 mmHg", "78 lần/phút", "36,6 °C",
              "Tỉnh, tiếp xúc tốt. MMSE 25/30. Không dấu thần kinh khu trú.", "Đau đầu kéo dài, giảm trí nhớ nhẹ", 7,
              "MRI sọ não, điều chỉnh thuốc hạ áp và hạ mỡ máu, hẹn tái khám.", "97%"),
         labs=[("Cholesterol toàn phần: 6,8 mmol/L", "Tăng"), ("Glucose máu lúc đói: 6,0 mmol/L", "Tăng"), ("Creatinin: 98 µmol/L", "Bình thường")],
         drugs=[("Amlodipin 5 mg", 30, "viên"), ("Atorvastatin 20 mg", 30, "viên"), ("Piracetam 800 mg", 60, "viên")], surgery=[]),
    dict(pid=21, at="2026-06-30 01:20", dept=6, doctor="BS. Phạm Văn Đức", cls="OUTPATIENT",
         dx="Đau ngực, khó thở khi gắng sức",
         studies=[study(1,
                        "Hai phế trường tăng đậm nhẹ mạng mạch, chưa thấy đám mờ khu trú. Bóng tim to, chỉ số tim/lồng ngực khoảng 0,55. Cung động mạch chủ giãn và vôi hóa. Góc sườn hoành hai bên nhọn.",
                        "Bóng tim to, xơ vữa cung động mạch chủ.", "Bóng tim to, vôi hóa cung động mạch chủ; phổi chưa thấy tổn thương nhu mô.",
                        "Siêu âm tim và hội chẩn tim mạch.")],
         ov=ov("Đau ngực, khó thở khi gắng sức", "Tức nặng ngực trái khi đi bộ khoảng 200 m, nghỉ thì đỡ, 2 tuần nay. Không ngất.",
              "Tăng huyết áp, rối loạn lipid máu. MRI sọ não 2/2026: teo não nhẹ, tổn thương chất trắng vi mạch.", NO_ALLERGY, "158/94 mmHg", "86 lần/phút", "36,7 °C",
              "Tim đều, không tiếng thổi. Phổi thô nhẹ. Phù nhẹ hai cổ chân.", "Đau ngực, khó thở khi gắng sức", 6,
              "X-quang ngực, điện tim, men tim, chuyển khám tim mạch.", "95%"),
         labs=[("Troponin I: 0,02 ng/mL", "Bình thường"), ("NT-proBNP: 410 pg/mL", "Tăng"), ("Creatinin: 108 µmol/L", "Tăng")],
         drugs=[("Isosorbid mononitrat 30 mg", 30, "viên"), ("Aspirin 81 mg", 30, "viên")], surgery=[]),
    dict(pid=21, at="2026-09-22 02:30", dept=7, doctor="BS. Trần Quốc Bảo", cls="OUTPATIENT",
         dx="Chóng mặt, tăng huyết áp",
         studies=[study(3,
                        "Giãn nhẹ rãnh cuốn não và não thất bên. Vài ổ giảm tỷ trọng nhỏ ở chất trắng quanh não thất hai bên. Một ổ khuyết khoảng 6 mm nhân xám trung ương bên phải, không thay đổi so với MRI 2/2026. Không thấy xuất huyết, không lệch đường giữa.",
                        "Teo não, ổ khuyết hạch nền phải, bệnh lý chất trắng vi mạch.",
                        "Teo não nhẹ, ổ khuyết cũ hạch nền phải và tổn thương chất trắng quanh não thất; không có xuất huyết.",
                        "Kiểm soát chặt huyết áp và mỡ máu, tái khám thần kinh khi có triệu chứng mới.")],
         ov=ov("Chóng mặt, huyết áp cao", "Chóng mặt khi đứng dậy và đi lại, đo huyết áp tại nhà 165/98 mmHg, 1 tuần nay. Không yếu liệt, không nói khó.",
              "Tăng huyết áp, rối loạn lipid máu, bóng tim to (6/2026). Teo não nhẹ (MRI 2/2026).", NO_ALLERGY, "166/98 mmHg", "82 lần/phút", "36,6 °C",
              "Tỉnh, không dấu thần kinh khu trú. Dáng đi hơi chậm.", "Chóng mặt, tăng huyết áp", 7,
              "CT sọ não, điều chỉnh thuốc hạ áp, hẹn tái khám 2 tuần.", "97%"),
         labs=[("Cholesterol toàn phần: 6,5 mmol/L", "Tăng"), ("LDL-Cholesterol: 4,4 mmol/L", "Tăng"), ("Glucose máu lúc đói: 6,3 mmol/L", "Tăng")],
         drugs=[("Perindopril + Amlodipin 5/5 mg", 30, "viên"), ("Atorvastatin 40 mg", 30, "viên"), ("Aspirin 81 mg", 30, "viên")], surgery=[]),
]
# ---------------------------------------------------------------------------------------------------- hết dữ liệu


def dt(s: str) -> datetime:
    return datetime.strptime(s, "%Y-%m-%d %H:%M")


def fmt_sql(d: datetime) -> str:
    return d.strftime("%Y-%m-%d %H:%M:%S")


def fmt_ts(d: datetime) -> str:
    return d.strftime("%Y-%m-%dT%H:%M:%SZ")


def q(v) -> str:
    """Literal SQL: NULL hoặc chuỗi đã escape."""
    if v is None:
        return "NULL"
    return "'" + str(v).replace("\\", "\\\\").replace("'", "''") + "'"


def build():
    """Trả về danh sách bản ghi đã gán id và mốc thời gian."""
    orders, studies, reports, history, snapshots = [], [], [], [], []
    order_seq: dict[str, int] = defaultdict(int)
    acc_seq: dict[str, int] = defaultdict(int)
    oid, sid, rid, hid = FIRST_ORDER_ID, FIRST_STUDY_ID, FIRST_REPORT_ID, FIRST_HISTORY_ID
    uid_n = 100  # study_instance_uid giả 1.2.826.0.1.3680043.8.498.10000100+ (không trỏ tới ảnh thật trong Orthanc)

    for i, e in enumerate(ENCOUNTERS):
        at = dt(e["at"])
        day = at.strftime("%Y%m%d")
        order_seq[day] += 1
        o = dict(id=oid, order_code=f"PH{day}{order_seq[day]:03d}", pid=e["pid"], visit_code=f"VV{day[2:]}{order_seq[day]:03d}",
                 dept=e["dept"], doctor=e["doctor"], cls=e["cls"], room=e.get("room"), bed=e.get("bed"), dx=e["dx"], at=at, studies=[])
        orders.append(o)
        reader, approver = (4, 5) if i % 2 == 0 else (6, 7)
        cursor = at + timedelta(minutes=20)
        for s in e["studies"]:
            acc_seq[day] += 1
            dev = SVC[s["svc"]][0]
            sched = cursor
            started, completed = sched + timedelta(minutes=10), sched + timedelta(minutes=25)
            uid = f"1.2.826.0.1.3680043.8.498.{10000000 + uid_n}"
            uid_n += 1
            st = dict(id=sid, acc=f"{day}{acc_seq[day]:05d}", order_id=oid, svc=s["svc"], dev=dev, uid=uid, sched=sched, started=started,
                      completed=completed, reader=reader, approver=approver)
            studies.append(st)
            # lịch sử trạng thái: cùng nhịp với ca 1 của V13 (+40, +70, +90, +115 phút sau completed_at)
            steps = [(None, "SCHEDULED", 2, at), ("SCHEDULED", "UNREAD", 3, completed),
                     ("UNREAD", "READING", reader, completed + timedelta(minutes=40)),
                     ("READING", "READ", reader, completed + timedelta(minutes=70)),
                     ("READ", "APPROVING", approver, completed + timedelta(minutes=90)),
                     ("APPROVING", "APPROVED", approver, completed + timedelta(minutes=115))]
            for frm, to, by, when in steps:
                history.append(dict(id=hid, study_id=sid, frm=frm, to=to, by=by, at=when))
                hid += 1
            reports.append(dict(id=rid, study_id=sid, tech=s["tech"], find=s["find"], diag=s["diag"], concl=s["concl"], rec=s["rec"],
                                created_by=reader, created_at=completed + timedelta(minutes=70), approved_by=approver,
                                approved_at=completed + timedelta(minutes=115)))
            rid += 1
            o["studies"].append(sid)
            sid += 1
            cursor = completed + timedelta(minutes=10)
        payload = {"overview": e["ov"],
                   "labs": [{"stt": n + 1, "ten": t, "trang_thai": tt} for n, (t, tt) in enumerate(e["labs"])],
                   "functional": [],
                   "drugs": [{"ten": t, "so_luong": n, "don_vi": u} for t, n, u in e["drugs"]],
                   "surgery": [{"ten": t, "ngay": d, "ghi_chu": g} for t, d, g in e["surgery"]]}
        snapshots.append(dict(order_id=oid, payload=payload, fetched_at=at))
        oid += 1
    return orders, studies, reports, history, snapshots, order_seq, acc_seq


def validate(orders, studies):
    v13 = V13.read_text(encoding="utf-8")
    for o in orders:
        assert o["order_code"] not in v13, f"trùng order_code với V13: {o['order_code']}"
    for s in studies:
        assert s["acc"] not in v13, f"trùng accession với V13: {s['acc']}"
        assert s["uid"] not in v13, f"trùng study_instance_uid với V13: {s['uid']}"
    codes = [o["order_code"] for o in orders]
    assert len(codes) == len(set(codes)), "order_code trùng trong bộ dữ liệu"
    per_patient = defaultdict(int)
    for o in orders:
        per_patient[o["pid"]] += 1
    assert len(per_patient) == 10, f"cần đúng 10 bệnh nhân, có {len(per_patient)}"
    assert all(1 <= n <= 3 for n in per_patient.values()), "mỗi bệnh nhân cần 1-3 lần khám cũ"


def sql_text() -> str:
    orders, studies, reports, history, snapshots, order_seq, acc_seq = build()
    validate(orders, studies)
    pids = sorted({o["pid"] for o in orders})
    L = []
    a = L.append
    a("-- V16: LỊCH SỬ KHÁM CŨ cho 10 bệnh nhân đang có trên worklist (2026-12-12). TOÀN BỘ LÀ DỮ LIỆU HƯ CẤU.")
    a(f"--   * Bệnh nhân id {', '.join(map(str, pids))}: mỗi người 1-3 lần khám TRƯỚC lần khám hiện tại, nội dung khác lần hiện tại")
    a("--     (khác dịch vụ / khoa / chẩn đoán), để màn \"Lịch sử khám\" (IN-27, GET /patients/{id}/timeline) có gì để xem.")
    a(f"--   * {len(orders)} chỉ định cũ (id {orders[0]['id']}-{orders[-1]['id']}), {len(studies)} ca chụp đã APPROVED (id {studies[0]['id']}-{studies[-1]['id']}),")
    a(f"--     {len(reports)} báo cáo APPROVED, {len(history)} dòng lịch sử trạng thái, {len(snapshots)} snapshot lâm sàng (kèm phiên bản 1).")
    a("--   * Chỉ THÊM dòng mới; không sửa/xóa dữ liệu V13/V14. Chỉ định cũ không có phía HIS (source = MANUAL) nên")
    a("--     his-orders.json KHÔNG đổi. study_instance_uid là UID giả, không trỏ tới ảnh trong Orthanc.")
    a("--   * Lần khám nội trú cũ chỉ ghi chữ room/bed trên chỉ định; KHÔNG tạo bed_assignment, không đổi cờ bed/room.")
    a("--   * D34 demo: lần khám do 'BS. Lâm Sàng (demo)' chỉ định → tài khoản bslamsang xem được lâm sàng; các lần của bác sĩ khác")
    a("--     thì bslamsang chỉ thấy ca chụp + báo cáo (clinical_restricted).")
    a("--   * Test backend KHÔNG chạy file này (support.SchemaMigrationsAfterSeedConfig.SEED_VERSIONS có 16).")
    a("--   * Sinh bằng database/tools/gen_seed_history.py (cùng bộ dữ liệu với Frontend/src/shared/api/mock/seed.ts).")
    a("")
    a("-- ---------------------------------------------------------------- 1. Chỉ định cũ")
    a("INSERT INTO imaging_order (id, order_code, patient_id, visit_code, source, his_order_id, sync_status, ordering_department_id, ordering_doctor_name, patient_class, room, bed, clinical_diagnosis, ordered_at, created_at, updated_at) VALUES")
    rows = []
    for o in orders:
        t = q(fmt_sql(o["at"]))
        rows.append(f"    ({o['id']}, {q(o['order_code'])}, {o['pid']}, {q(o['visit_code'])}, 'MANUAL', NULL, 'NOT_SYNCED', {o['dept']}, {q(o['doctor'])}, {q(o['cls'])}, {q(o['room'])}, {q(o['bed'])}, {q(o['dx'])}, {t}, {t}, {t})")
    a(",\n".join(rows) + ";")
    a("")
    a("-- ---------------------------------------------------------------- 2. Ca chụp (tất cả APPROVED)")
    a("INSERT INTO study (id, accession_number, order_id, service_item_id, device_id, status, study_instance_uid, scheduled_at, started_at, completed_at, performed_by_user_id, reading_user_id, approving_user_id, created_at, updated_at) VALUES")
    order_at = {o["id"]: o["at"] for o in orders}
    rows = []
    for s in studies:
        c = q(fmt_sql(order_at[s["order_id"]]))
        rows.append(f"    ({s['id']}, {q(s['acc'])}, {s['order_id']}, {s['svc']}, {s['dev']}, 'APPROVED', {q(s['uid'])}, {q(fmt_sql(s['sched']))}, {q(fmt_sql(s['started']))}, {q(fmt_sql(s['completed']))}, 3, {s['reader']}, {s['approver']}, {c}, {c})")
    a(",\n".join(rows) + ";")
    a("")
    a("-- ---------------------------------------------------------------- 3. Lịch sử trạng thái (append-only)")
    a("INSERT INTO study_status_history (id, study_id, from_status, to_status, changed_by_user_id, changed_at, reason) VALUES")
    rows = [f"    ({h['id']}, {h['study_id']}, {q(h['frm'])}, {q(h['to'])}, {h['by']}, {q(fmt_sql(h['at']))}, NULL)" for h in history]
    a(",\n".join(rows) + ";")
    a("")
    a("-- ---------------------------------------------------------------- 4. Báo cáo (phiên bản 1, APPROVED)")
    a("INSERT INTO report (id, study_id, version, status, origin, technique, findings, diagnosis, conclusion, recommendation, created_by_user_id, created_at, approved_by_user_id, approved_at) VALUES")
    rows = [f"    ({r['id']}, {r['study_id']}, 1, 'APPROVED', 'MANUAL', {q(r['tech'])}, {q(r['find'])}, {q(r['diag'])}, {q(r['concl'])}, {q(r['rec'])}, {r['created_by']}, {q(fmt_sql(r['created_at']))}, {r['approved_by']}, {q(fmt_sql(r['approved_at']))})" for r in reports]
    a(",\n".join(rows) + ";")
    a("")
    a("-- ---------------------------------------------------------------- 5. Snapshot lâm sàng + phiên bản 1 (V15 đã có bảng phiên bản)")
    a("INSERT INTO clinical_snapshot (order_id, payload, fetched_at, source) VALUES")
    rows = [f"    ({s['order_id']}, CAST({q(json.dumps(s['payload'], ensure_ascii=False, separators=(',', ':')))} AS JSON), {q(fmt_sql(s['fetched_at']))}, 'SEED')" for s in snapshots]
    a(",\n".join(rows) + ";")
    a("")
    a("INSERT INTO clinical_snapshot_version (snapshot_id, version_no, payload, source, edited_at, edited_by, change_note)")
    a("SELECT id, 1, payload, source, fetched_at, NULL, 'Bản gốc'")
    a(f"FROM clinical_snapshot WHERE order_id BETWEEN {orders[0]['id']} AND {orders[-1]['id']};")
    a("")
    a("-- ---------------------------------------------------------------- 6. Bộ đếm số tuần tự (để sinh số mới không đụng ngày cũ; cùng quy ước V9)")
    a("INSERT INTO daily_sequence (seq_key, seq_value) VALUES")
    rows = [f"    ('ACC:{d}', {n})" for d, n in sorted(acc_seq.items())] + [f"    ('ORD:PH{d}', {n})" for d, n in sorted(order_seq.items())]
    a(",\n".join(rows))
    a("ON DUPLICATE KEY UPDATE seq_value = GREATEST(seq_value, VALUES(seq_value));")
    a("")
    return "\n".join(L)


def ts_blocks() -> str:
    """Các khối dán vào seed.ts: IMAGING_ORDERS, STUDIES, REPORTS, STATUS_HISTORY, CLINICAL_SNAPSHOTS."""
    orders, studies, reports, history, snapshots, *_ = build()
    order_at = {o["id"]: o["at"] for o in orders}
    out = ["// ===== IMAGING_ORDERS ====="]
    for o in orders:
        out.append(f"  {{ id: {o['id']}, order_code: '{o['order_code']}', patient_id: {o['pid']}, visit_code: '{o['visit_code']}', source: 'MANUAL', his_order_id: null, sync_status: 'NOT_SYNCED', ordering_department_id: {o['dept']}, ordering_doctor_name: {js(o['doctor'])}, patient_class: '{o['cls']}', room: {js(o['room'])}, bed: {js(o['bed'])}, clinical_diagnosis: {js(o['dx'])}, ordered_at: '{fmt_ts(o['at'])}' }},")
    out.append("// ===== STUDIES =====")
    for s in studies:
        out.append(f"  {{ id: {s['id']}, accession_number: '{s['acc']}', order_id: {s['order_id']}, service_item_id: {s['svc']}, device_id: {s['dev']}, status: 'APPROVED', study_instance_uid: '{s['uid']}', scheduled_at: '{fmt_ts(s['sched'])}', started_at: '{fmt_ts(s['started'])}', completed_at: '{fmt_ts(s['completed'])}', due_at: null, performed_by: userRef(3), reading_user: userRef({s['reader']}), approving_user: userRef({s['approver']}) }},")
    out.append("// ===== REPORTS =====")
    for r in reports:
        out.append(f"  {{ id: {r['id']}, study_id: {r['study_id']}, version: 1, status: 'APPROVED', origin: 'MANUAL', technique: {js(r['tech'])}, findings: {js(r['find'])}, diagnosis: {js(r['diag'])}, conclusion: {js(r['concl'])}, recommendation: {js(r['rec'])}, created_by: userRef({r['created_by']}), created_at: '{fmt_ts(r['created_at'])}', approved_by: userRef({r['approved_by']}), approved_at: '{fmt_ts(r['approved_at'])}' }},")
    out.append("// ===== STATUS_HISTORY =====")
    for h in history:
        out.append(f"  {{ id: {h['id']}, study_id: {h['study_id']}, from_status: {js(h['frm'])}, to_status: '{h['to']}', changed_by: userRef({h['by']}), changed_at: '{fmt_ts(h['at'])}', reason: null, note: null }},")
    out.append("// ===== CLINICAL_SNAPSHOTS =====")
    for sn in snapshots:
        out.append(f"  {sn['order_id']}: {js_obj(sn['payload'], 2)},")
    return "\n".join(out) + "\n"


def js(v) -> str:
    if v is None:
        return "null"
    return "'" + str(v).replace("\\", "\\\\").replace("'", "\\'") + "'"


def js_obj(v, ind: int) -> str:
    """Xuất JSON dạng literal TypeScript (khóa không ngoặc nếu hợp lệ, chuỗi nháy đơn)."""
    pad = " " * ind
    if isinstance(v, dict):
        if not v:
            return "{}"
        items = []
        for k, x in v.items():
            key = k if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", k) else js(k)
            items.append(f"{pad}  {key}: {js_obj(x, ind + 2)},")
        return "{\n" + "\n".join(items) + f"\n{pad}}}"
    if isinstance(v, list):
        if not v:
            return "[]"
        items = [f"{pad}  {js_obj(x, ind + 2)}," for x in v]
        return "[\n" + "\n".join(items) + f"\n{pad}]"
    if isinstance(v, (int, float)):
        return str(v)
    return js(v)


def main():
    sql = sql_text()
    if "--check" in sys.argv:
        cur = OUT_SQL.read_text(encoding="utf-8") if OUT_SQL.exists() else ""
        if cur.replace("\r\n", "\n") != sql.replace("\r\n", "\n"):
            print("V16 LỆCH với script (chạy lại không kèm --check để ghi đè).")
            sys.exit(1)
        print("V16 khớp script.")
        return
    OUT_SQL.write_text(sql, encoding="utf-8", newline="\n")
    print(f"Đã ghi {OUT_SQL.relative_to(ROOT)}")
    if "--ts" in sys.argv:
        out_ts = Path(sys.argv[sys.argv.index("--ts") + 1])
        out_ts.parent.mkdir(parents=True, exist_ok=True)
        out_ts.write_text(ts_blocks(), encoding="utf-8", newline="\n")
        print(f"Đã ghi {out_ts} (khối dán vào Frontend/src/shared/api/mock/seed.ts)")


if __name__ == "__main__":
    main()
