#!/usr/bin/env python3
"""
Sinh V17__seed_worklist_for_new_patients.sql + khối TypeScript cho Frontend mock.

Mục đích: 50 bệnh nhân V14 (id 34-83) mới chỉ có hồ sơ, chưa có chỉ định/ca chụp nên KHÔNG hiện ở worklist. V17 cho MỖI người
một chỉ định hiện tại + một ca chụp, trạng thái trải đủ 7 giá trị, ngày sau lúc hồ sơ được tạo (created_at của V14).

TOÀN BỘ LÀ DỮ LIỆU HƯ CẤU (AGENTS.md mục 3). Kịch bản lâm sàng là mẫu chung, không lấy từ hồ sơ thật nào.

Cách dùng (từ thư mục gốc repo):
    PYTHONUTF8=1 python database/tools/gen_seed_worklist.py             # ghi V17
    PYTHONUTF8=1 python database/tools/gen_seed_worklist.py --ts <file>  # ghi thêm khối TypeScript cho seed.ts
    PYTHONUTF8=1 python database/tools/gen_seed_worklist.py --check      # thoát 1 nếu V17 trong repo lệch với script

Dùng chung hằng số và hàm với gen_seed_history.py (V16). Id nối tiếp V16: imaging_order từ 55, study từ 60, report từ 43,
study_status_history từ 261. Chỉ định mới đều NGOẠI TRÚ (không tạo bed_assignment). Không có phía HIS (source = MANUAL).
"""
from __future__ import annotations

import json
import random
import re
import sys
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gen_seed_history import (  # noqa: E402
    DEMO_DOCTOR, NO_ALLERGY, SVC, fmt_sql, fmt_ts, js, js_obj, ov, q,
)

ROOT = Path(__file__).resolve().parents[2]
MIG = ROOT / "database" / "migrations"
OUT_SQL = MIG / "V17__seed_worklist_for_new_patients.sql"
RANDOM_SEED = 20261212
FIRST_ORDER_ID, FIRST_STUDY_ID, FIRST_REPORT_ID, FIRST_HISTORY_ID = 55, 60, 43, 261
FIRST_UID = 10000300
AS_OF = date(2026, 12, 10)

DOCTORS = {
    6: ["BS. Phạm Văn Đức", "BS.CKI Hoàng Minh Quân"],
    7: ["BS.CKII Nguyễn Thị Thu Hà", "BS. Trần Quốc Bảo", "ThS.BS Lê Thị Kim Ngân"],
    8: ["BS. Đặng Thanh Tùng", "BS.CKI Vũ Đình Khải"],
}

# Phân bố 50 trạng thái (đủ 7 giá trị).
STATUS_MIX = (["SCHEDULED"] * 12 + ["UNREAD"] * 8 + ["READING"] * 6 + ["READ"] * 5 + ["APPROVING"] * 5 +
              ["APPROVED"] * 12 + ["CANCELLED"] * 2)

CANCEL_REASONS = [
    "Bệnh nhân không đến chụp theo lịch hẹn, bác sĩ chỉ định đồng ý hủy phiếu.",
    "Triệu chứng đã hết sau điều trị ban đầu, bác sĩ chỉ định bỏ chỉ định chụp.",
]

# ---------------------------------------------------------------------------------------------------- kịch bản
# Mỗi kịch bản: dịch vụ, khoa có thể, chẩn đoán phiếu, lâm sàng, xét nghiệm, thuốc, và 2 biến thể kết quả (bình thường / bất thường).
SCENARIOS = {
    "HEAD": dict(
        svc=3, depts=[6, 7], dx="Đau đầu kéo dài, loại trừ tổn thương nội sọ", reason="Đau đầu kéo dài",
        hist="Đau đầu âm ỉ vùng trán và thái dương {d} ngày nay, tăng khi căng thẳng, kèm mệt mỏi. Không nôn, không sốt, không yếu liệt.",
        past="Chưa ghi nhận bệnh lý đáng kể.", exam="Tỉnh, không dấu thần kinh khu trú. Cổ mềm. Tim đều, phổi trong.",
        plan="CT sọ não loại trừ tổn thương, thuốc giảm đau, hẹn tái khám.",
        labs=[("Công thức máu: WBC 7,2 G/L; HGB 138 g/L; PLT 245 G/L", "Bình thường"), ("Glucose máu lúc đói: 5,3 mmol/L", "Bình thường")],
        drugs=[("Paracetamol 500 mg", 20, "viên"), ("Vitamin B1 + B6 + B12", 30, "viên")],
        variants=[
            ("Nhu mô não hai bán cầu và tiểu não không thấy vùng thay đổi tỷ trọng khu trú. Hệ thống não thất cân đối, không giãn. Đường giữa không lệch. Không thấy tụ máu nội sọ.",
             "Chưa phát hiện bất thường trên CT sọ não không tiêm thuốc.", "Chưa thấy tổn thương nhu mô não và xuất huyết nội sọ.",
             "Nếu triệu chứng kéo dài hoặc có dấu thần kinh khu trú, cân nhắc chụp MRI sọ não."),
            ("Nhu mô não không thấy vùng thay đổi tỷ trọng khu trú. Niêm mạc xoang sàng và xoang hàm hai bên dày nhẹ. Hệ thống não thất cân đối. Đường giữa không lệch.",
             "Viêm xoang cạnh mũi, chưa thấy tổn thương nội sọ.", "Dày niêm mạc xoang sàng, xoang hàm hai bên; chưa thấy tổn thương nội sọ.",
             "Khám Tai Mũi Họng, đối chiếu lâm sàng."),
        ]),
    "TRAUMA": dict(
        svc=3, depts=[6], dx="Va đập đầu, theo dõi chấn thương sọ não nhẹ", reason="Đau đầu sau va đập",
        hist="Bị va đập vùng đầu khi {c} cách nhập viện khoảng {h} giờ, không mất ý thức, sau đó đau đầu và choáng nhẹ. Không nôn.",
        past="Không có tiền sử bệnh lý đáng kể.", exam="Tỉnh, Glasgow 15 điểm. Sưng nề da đầu nhỏ, không chảy máu tai mũi. Đồng tử đều, phản xạ ánh sáng tốt.",
        plan="CT sọ não loại trừ tổn thương, theo dõi thần kinh 24 giờ, thuốc giảm đau.",
        labs=[("Công thức máu: WBC 9,1 G/L; HGB 140 g/L; PLT 230 G/L", "Bình thường")],
        drugs=[("Paracetamol 500 mg", 10, "viên")],
        variants=[
            ("Nhu mô não hai bán cầu và tiểu não không thấy vùng thay đổi tỷ trọng khu trú. Đường giữa không lệch. Không thấy tụ máu nội sọ. Xương sọ không thấy đường vỡ.",
             "Không thấy tổn thương nội sọ và xương sọ.", "Không có xuất huyết nội sọ hay vỡ xương sọ.",
             "Theo dõi thần kinh tại nhà, quay lại ngay nếu nôn nhiều, lơ mơ hoặc đau đầu tăng."),
            ("Nhu mô não không thấy vùng thay đổi tỷ trọng khu trú. Phần mềm vùng thái dương phải sưng nhẹ. Xương sọ không thấy đường vỡ. Đường giữa không lệch.",
             "Sưng phần mềm vùng thái dương, không tổn thương nội sọ.", "Sưng phần mềm thái dương phải, không có xuất huyết nội sọ.",
             "Theo dõi thần kinh 24 giờ, chườm lạnh, thuốc giảm đau."),
        ]),
    "DIZZY": dict(
        svc=5, depts=[7], dx="Chóng mặt, tê yếu một bên tay, theo dõi thiếu máu não thoáng qua", reason="Chóng mặt, tê tay",
        hist="Chóng mặt từng cơn kèm tê nhẹ một bên tay kéo dài khoảng 15 - 20 phút rồi tự hết, {n} lần trong tuần qua. Không nói khó, không liệt mặt.",
        past="Tăng huyết áp, rối loạn lipid máu.", exam="Tỉnh, không liệt khu trú, không rung giật nhãn cầu. Tim đều, không tiếng thổi.",
        plan="MRI sọ não và mạch não, kiểm soát huyết áp và mỡ máu, chống kết tập tiểu cầu.",
        labs=[("Cholesterol toàn phần: 6,4 mmol/L", "Tăng"), ("LDL-Cholesterol: 4,2 mmol/L", "Tăng"), ("Glucose máu lúc đói: 6,0 mmol/L", "Tăng")],
        drugs=[("Aspirin 81 mg", 30, "viên"), ("Atorvastatin 20 mg", 30, "viên"), ("Amlodipin 5 mg", 30, "viên")],
        variants=[
            ("Một vài ổ tăng tín hiệu nhỏ trên T2/FLAIR ở chất trắng dưới vỏ hai bên, không hạn chế khuếch tán. Không thấy ổ nhồi máu cấp, không có xuất huyết hay khối choán chỗ. Đường giữa không lệch.",
             "Tổn thương chất trắng vi mạch, không có nhồi máu cấp.", "Vài ổ tăng tín hiệu chất trắng dưới vỏ, gợi ý bệnh lý vi mạch; không thấy nhồi máu cấp.",
             "Kiểm soát huyết áp, mỡ máu; chụp MRA mạch não nếu triệu chứng tái phát."),
            ("Nhu mô não hai bán cầu và tiểu não bình thường, không có vùng hạn chế khuếch tán. Hệ thống não thất cân đối. Các khoang dịch não tủy không giãn. Không thấy khối hay xuất huyết.",
             "Chưa phát hiện bất thường trên MRI sọ não.", "MRI sọ não chưa thấy tổn thương nhu mô.",
             "Theo dõi lâm sàng, tái khám nếu triệu chứng tái diễn."),
        ]),
    "COUGH": dict(
        svc=1, depts=[7, 6], dx="Ho, sốt vài ngày, theo dõi viêm phế quản", reason="Ho kéo dài, sốt nhẹ",
        hist="Ho có đờm {d} ngày nay, sốt nhẹ 37,5 - 38 độ C về chiều, mệt mỏi. Đã tự dùng thuốc ho không đỡ.",
        past="Chưa ghi nhận bệnh phổi mạn tính.", exam="Rì rào phế nang thô, ran ngáy rải rác hai phế trường. Tim đều.",
        plan="X-quang ngực thẳng, xét nghiệm công thức máu và CRP, kháng sinh theo dõi.",
        labs=[("Công thức máu: WBC 11,2 G/L; NEUT 73%", "Tăng"), ("CRP: 26 mg/L", "Tăng")],
        drugs=[("Amoxicillin + Acid clavulanic 625 mg", 14, "viên"), ("Acetylcystein 200 mg", 21, "gói")],
        variants=[
            ("Tăng đậm mạng mạch quanh rốn phổi hai bên. Chưa thấy đám mờ đông đặc khu trú. Góc sườn hoành hai bên nhọn. Bóng tim không to.",
             "Gợi ý viêm phế quản.", "Tăng đậm mạng mạch quanh rốn phổi hai bên, gợi ý viêm phế quản.",
             "Đối chiếu lâm sàng; chụp kiểm tra sau điều trị 2 - 4 tuần nếu còn triệu chứng."),
            ("Hai phế trường sáng đều, không thấy đám mờ khu trú. Rốn phổi hai bên không đậm. Góc sườn hoành hai bên nhọn. Bóng tim không to.",
             "Chưa phát hiện bất thường trên phim X-quang ngực thẳng.", "Chưa thấy tổn thương nhu mô phổi và màng phổi.", None),
        ]),
    "DYSPNEA": dict(
        svc=4, depts=[7], dx="Khó thở khi gắng sức, theo dõi tổn thương phổi", reason="Khó thở, đau tức ngực",
        hist="Khó thở tăng dần khi gắng sức {w} tuần, ho khan, đau tức ngực nhẹ. Không ho ra máu, không sốt.",
        past="Tiền sử viêm phế quản tái diễn, không có tiền sử lao.", exam="Thở hơi nhanh, rì rào phế nang giảm nhẹ ở đáy phổi. Tim đều, không tiếng thổi.",
        plan="CT ngực, đo chức năng hô hấp, xét nghiệm công thức máu.",
        labs=[("Công thức máu: WBC 9,6 G/L; HGB 136 g/L", "Bình thường"), ("D-dimer: 0,35 µg/mL FEU", "Bình thường"), ("CRP: 11 mg/L", "Tăng")],
        drugs=[("Salbutamol 100 mcg (bình xịt)", 1, "bình"), ("Acetylcystein 200 mg", 21, "gói")],
        variants=[
            ("Nốt đặc kích thước 7 x 6 mm ở phân thùy đỉnh thùy trên phổi phải, bờ đều, không vôi hóa. Không thấy hạch trung thất to. Không tràn dịch màng phổi. Nhu mô phổi còn lại không thấy tổn thương khác.",
             "Nốt phổi đơn độc thùy trên phải.", "Nốt đặc 7 mm thùy trên phổi phải, cần theo dõi.",
             "Chụp CT ngực liều thấp kiểm tra sau 3 tháng; đối chiếu yếu tố nguy cơ."),
            ("Tăng đậm mạng mạch và dày thành phế quản hai đáy phổi, vài vùng kính mờ nhỏ rải rác. Không thấy nốt hay khối. Không tràn dịch màng phổi. Hạch trung thất không to.",
             "Viêm phế quản, chưa thấy tổn thương nhu mô khu trú.", "Dày thành phế quản hai đáy phổi, gợi ý viêm phế quản.",
             "Đo chức năng hô hấp, đối chiếu lâm sàng."),
        ]),
    "BACK": dict(
        svc=2, depts=[8], dx="Đau thắt lưng, theo dõi thoái hóa cột sống / thoát vị đĩa đệm", reason="Đau lưng lan xuống chân",
        hist="Đau thắt lưng {m} tháng nay, tăng khi cúi và mang vác, lan xuống mông và mặt sau đùi, đau nhiều về đêm. Đã dùng thuốc giảm đau, đỡ ít.",
        past="Làm việc ngồi nhiều. Không chấn thương cột sống trước đây.", exam="Cột sống thắt lưng co cứng cơ cạnh sống, hạn chế cúi. Lasègue dương tính một bên ở khoảng 55 độ.",
        plan="X-quang cột sống thắt lưng, thuốc giảm đau kháng viêm, vật lý trị liệu.",
        labs=[("Công thức máu: WBC 6,9 G/L; HGB 144 g/L", "Bình thường"), ("CRP: 3 mg/L", "Bình thường")],
        drugs=[("Meloxicam 7,5 mg", 20, "viên"), ("Eperison 50 mg", 30, "viên"), ("Omeprazol 20 mg", 14, "viên")],
        variants=[
            ("Đường cong sinh lý cột sống thắt lưng giảm nhẹ. Mọc gai xương bờ trước thân đốt L3 - L5. Khe đĩa đệm L4 - L5 và L5 - S1 hẹp nhẹ. Chiều cao thân đốt sống được bảo tồn, không thấy hình ảnh xẹp hay phá hủy xương.",
             "Thoái hóa cột sống thắt lưng.", "Thoái hóa cột sống thắt lưng, hẹp khe đĩa đệm L4 - L5, L5 - S1.",
             "Cân nhắc chụp MRI cột sống thắt lưng nếu có triệu chứng chèn ép rễ thần kinh."),
            ("Đường cong sinh lý cột sống thắt lưng giảm. Khe đĩa đệm L5 - S1 hẹp rõ, bờ thân đốt đặc xương nhẹ. Các thân đốt sống không xẹp, không thấy hình ảnh phá hủy xương. Khớp cùng chậu hai bên bình thường.",
             "Hẹp khe đĩa đệm L5 - S1, nghi thoát vị đĩa đệm.", "Hẹp rõ khe đĩa đệm L5 - S1, gợi ý bệnh lý đĩa đệm.",
             "Đề nghị chụp MRI cột sống thắt lưng để đánh giá đĩa đệm và rễ thần kinh."),
        ]),
    "RUQ": dict(
        svc=6, depts=[8, 7], dx="Đau hạ sườn phải, theo dõi sỏi túi mật", reason="Đau bụng vùng hạ sườn phải",
        hist="Đau âm ỉ hạ sườn phải sau bữa ăn nhiều dầu mỡ, lan lên vai phải, kèm đầy bụng, buồn nôn. Không sốt, không vàng da.",
        past="Không có bệnh mạn tính. Chưa phẫu thuật vùng bụng.", exam="Bụng mềm, ấn đau nhẹ hạ sườn phải, Murphy âm tính. Gan lách không sờ thấy.",
        plan="Siêu âm ổ bụng, xét nghiệm men gan, hẹn tái khám.",
        labs=[("AST: 33 U/L; ALT: 38 U/L", "Bình thường"), ("Bilirubin toàn phần: 15 µmol/L", "Bình thường"), ("Amylase máu: 72 U/L", "Bình thường")],
        drugs=[("Drotaverin 40 mg", 20, "viên"), ("Omeprazol 20 mg", 14, "viên")],
        variants=[
            ("Gan kích thước bình thường, cấu trúc echo đồng nhất. Túi mật căng, thành dày 2 mm, trong lòng có 2 sỏi, sỏi lớn nhất 11 mm kèm bóng cản. Đường mật trong và ngoài gan không giãn, ống mật chủ 5 mm. Tụy, lách và hai thận không thấy bất thường.",
             "Sỏi túi mật.", "Sỏi túi mật, chưa có dấu hiệu viêm túi mật cấp.", "Khám chuyên khoa tiêu hóa - gan mật hoặc ngoại tổng hợp để tư vấn điều trị."),
            ("Gan kích thước bình thường, cấu trúc echo đồng nhất. Túi mật căng vừa, thành mỏng, lòng không có sỏi. Đường mật trong và ngoài gan không giãn, ống mật chủ 4 mm. Tụy, lách, hai thận không thấy bất thường.",
             "Chưa phát hiện bất thường trên siêu âm ổ bụng.", "Siêu âm ổ bụng chưa thấy bất thường.", None),
        ]),
    "LIVER": dict(
        svc=6, depts=[7, 8], dx="Tầm soát bệnh gan mật, theo dõi gan nhiễm mỡ", reason="Khám tầm soát gan mật",
        hist="Men gan cao nhẹ trong lần khám sức khỏe gần nhất, thỉnh thoảng đầy bụng sau ăn. Không đau bụng, không vàng da, không sụt cân.",
        past="Thừa cân. Uống rượu bia dịp lễ.", exam="Bụng mềm, gan không to, không đau. Không phù, không vàng da.",
        plan="Siêu âm ổ bụng, xét nghiệm men gan và mỡ máu, tư vấn ăn uống và giảm cân.",
        labs=[("AST: 44 U/L; ALT: 56 U/L", "Tăng"), ("Cholesterol toàn phần: 5,9 mmol/L", "Tăng"), ("Glucose máu lúc đói: 5,6 mmol/L", "Bình thường")],
        drugs=[("Silymarin 140 mg", 60, "viên")],
        variants=[
            ("Gan kích thước bình thường, tăng echo lan tỏa nhẹ, bờ đều. Túi mật không sỏi, thành mỏng. Đường mật không giãn. Tụy, lách, hai thận không thấy bất thường. Không có dịch tự do ổ bụng.",
             "Gan nhiễm mỡ mức độ nhẹ.", "Gan nhiễm mỡ nhẹ, chưa thấy tổn thương khu trú.", "Điều chỉnh chế độ ăn, giảm cân, kiểm tra men gan sau 3 tháng."),
            ("Gan hơi to, tăng echo rõ, giảm xuyên âm vùng sâu, bờ đều. Túi mật không sỏi. Tĩnh mạch cửa không giãn. Lách không to. Hai thận bình thường.",
             "Gan nhiễm mỡ mức độ vừa.", "Gan nhiễm mỡ mức độ vừa, chưa thấy dấu hiệu xơ gan.", "Giảm cân, hạn chế rượu bia, kiểm tra men gan và siêu âm lại sau 3 - 6 tháng."),
        ]),
    "CHECKUP": dict(
        svc=1, depts=[7], dx="Khám sức khỏe định kỳ", reason="Khám sức khỏe định kỳ",
        hist="Không có triệu chứng. Khám sức khỏe theo lịch hằng năm.", past="Không có bệnh mạn tính.",
        exam="Tim đều, phổi trong, bụng mềm. Không phù.", plan="X-quang ngực, xét nghiệm cơ bản, hẹn khám lại sau 12 tháng.",
        labs=[("Công thức máu: WBC 6,7 G/L; HGB 134 g/L", "Bình thường"), ("Glucose máu lúc đói: 5,1 mmol/L", "Bình thường")],
        drugs=[],
        variants=[
            ("Hai phế trường sáng đều, không thấy đám mờ khu trú. Rốn phổi hai bên không đậm. Góc sườn hoành hai bên nhọn. Bóng tim không to, chỉ số tim/lồng ngực khoảng 0,45. Khung xương lồng ngực không thấy tổn thương.",
             "Chưa phát hiện bất thường trên phim X-quang ngực thẳng.", "Chưa thấy tổn thương nhu mô phổi và màng phổi trên phim X-quang ngực thẳng.", None),
            ("Hai phế trường sáng đều, không thấy đám mờ khu trú. Bóng tim to nhẹ, chỉ số tim/lồng ngực khoảng 0,52. Cung động mạch chủ vôi hóa nhẹ. Góc sườn hoành hai bên nhọn.",
             "Bóng tim to nhẹ, vôi hóa cung động mạch chủ.", "Bóng tim to nhẹ, phổi chưa thấy tổn thương nhu mô.", "Siêu âm tim và theo dõi huyết áp."),
        ]),
}

AGE_POOLS = {
    "child": ["TRAUMA", "COUGH"],
    "adult": ["HEAD", "TRAUMA", "COUGH", "DYSPNEA", "BACK", "RUQ", "LIVER", "CHECKUP"],
    "senior": ["DIZZY", "DYSPNEA", "COUGH", "BACK", "RUQ", "CHECKUP", "HEAD"],
}


# ---------------------------------------------------------------------------------------------------- nạp bệnh nhân V14
def load_patients() -> list[dict]:
    text = (MIG / "V14__seed_more_patients.sql").read_text(encoding="utf-8")
    rx = re.compile(r"^\s+\((\d+), '(BN\d+)', '([^']+)', '(\d{4}-\d\d-\d\d)', '(\w+)', '([MF])',.*?"
                    r"'(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)', '(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)', '\w+'\)", re.M)
    out = []
    for m in rx.finditer(text):
        dob = datetime.strptime(m.group(4), "%Y-%m-%d").date()
        age = AS_OF.year - dob.year - ((AS_OF.month, AS_OF.day) < (dob.month, dob.day))
        out.append(dict(id=int(m.group(1)), code=m.group(2), name=m.group(3), age=age, gender=m.group(6),
                        created=datetime.strptime(m.group(7), "%Y-%m-%d %H:%M:%S")))
    assert len(out) == 50, f"đọc được {len(out)} bệnh nhân từ V14, cần 50"
    return out


def existing_seq() -> tuple[dict[str, int], dict[str, int]]:
    """Số tuần tự lớn nhất đã dùng theo ngày trong V13 + V16 (accession và order_code), để V17 nối tiếp."""
    acc, order = defaultdict(int), defaultdict(int)
    for f in ("V13__reseed_vietnamese_demo_data.sql", "V16__seed_exam_history.sql"):
        t = (MIG / f).read_text(encoding="utf-8")
        for m in re.finditer(r"'(\d{8})(\d{5})'", t):
            acc[m.group(1)] = max(acc[m.group(1)], int(m.group(2)))
        for m in re.finditer(r"'PH(\d{8})(\d{3})'", t):
            order[m.group(1)] = max(order[m.group(1)], int(m.group(2)))
    return acc, order


# ---------------------------------------------------------------------------------------------------- dựng dữ liệu
def build():
    rng = random.Random(RANDOM_SEED)
    patients = load_patients()
    statuses = STATUS_MIX[:]
    rng.shuffle(statuses)
    acc_seq, ord_seq = existing_seq()
    base_acc, base_ord = dict(acc_seq), dict(ord_seq)
    orders, studies, reports, history, snapshots = [], [], [], [], []
    oid, sid, rid, hid, uid_n = FIRST_ORDER_ID, FIRST_STUDY_ID, FIRST_REPORT_ID, FIRST_HISTORY_ID, FIRST_UID

    for i, p in enumerate(patients):
        pool = AGE_POOLS["child" if p["age"] < 18 else "senior" if p["age"] >= 60 else "adult"]
        key = rng.choice(pool)
        sc = SCENARIOS[key]
        dept = rng.choice(sc["depts"])
        doctor = DEMO_DOCTOR if (dept in (7, 8) and rng.random() < 0.15) else rng.choice(DOCTORS[dept])
        status = statuses[i]
        at = p["created"] + timedelta(minutes=rng.randint(15, 60))
        day = at.strftime("%Y%m%d")
        ord_seq[day] += 1
        acc_seq[day] += 1
        code = f"PH{day}{ord_seq[day]:03d}"
        orders.append(dict(id=oid, code=code, pid=p["id"], visit=f"VV{day[2:]}{ord_seq[day]:03d}", dept=dept, doctor=doctor,
                           dx=sc["dx"], at=at))

        svc = sc["svc"]
        dev = SVC[svc][0]
        sched = at + timedelta(minutes=30)
        started = sched + timedelta(minutes=10)
        completed = sched + timedelta(minutes=25)
        reader, approver = (4, 5) if rng.random() < 0.5 else (6, 7)
        st = dict(id=sid, acc=f"{day}{acc_seq[day]:05d}", order_id=oid, svc=svc, dev=dev, status=status, sched=sched,
                  started=None, completed=None, performed=None, reader=None, approver=None, uid=None)
        if status not in ("SCHEDULED", "CANCELLED"):
            st.update(started=started, completed=completed, performed=3, uid=f"1.2.826.0.1.3680043.8.498.{uid_n}")
            uid_n += 1
        if status in ("READING", "READ", "APPROVING", "APPROVED"):
            st["reader"] = reader
        if status in ("APPROVING", "APPROVED"):
            st["approver"] = approver
        studies.append(st)

        # lịch sử trạng thái
        steps = [(None, "SCHEDULED", 2, at, None)]
        if status == "CANCELLED":
            steps.append(("SCHEDULED", "CANCELLED", 3, at + timedelta(hours=2), rng.choice(CANCEL_REASONS)))
        else:
            chain = ["UNREAD", "READING", "READ", "APPROVING", "APPROVED"]
            offsets = {"UNREAD": 0, "READING": 40, "READ": 70, "APPROVING": 90, "APPROVED": 115}
            actors = {"UNREAD": 3, "READING": reader, "READ": reader, "APPROVING": approver, "APPROVED": approver}
            prev = "SCHEDULED"
            for s in chain:
                if status == "SCHEDULED":
                    break
                steps.append((prev, s, actors[s], completed + timedelta(minutes=offsets[s]), None))
                prev = s
                if s == status:
                    break
        for frm, to, by, when, reason in steps:
            history.append(dict(id=hid, study_id=sid, frm=frm, to=to, by=by, at=when, reason=reason))
            hid += 1

        # báo cáo
        v = sc["variants"][rng.randrange(len(sc["variants"]))]
        tech = SVC[svc][1]
        if status == "READING":
            reports.append(dict(id=rid, study_id=sid, status="DRAFT", tech=tech, find=v[0], diag=None, concl=None, rec=None,
                                created_by=reader, created_at=completed + timedelta(minutes=45), approved_by=None, approved_at=None))
            rid += 1
        elif status in ("READ", "APPROVING"):
            reports.append(dict(id=rid, study_id=sid, status="FINAL", tech=tech, find=v[0], diag=v[1], concl=v[2], rec=v[3],
                                created_by=reader, created_at=completed + timedelta(minutes=70), approved_by=None, approved_at=None))
            rid += 1
        elif status == "APPROVED":
            reports.append(dict(id=rid, study_id=sid, status="APPROVED", tech=tech, find=v[0], diag=v[1], concl=v[2], rec=v[3],
                                created_by=reader, created_at=completed + timedelta(minutes=70), approved_by=approver,
                                approved_at=completed + timedelta(minutes=115)))
            rid += 1

        # snapshot lâm sàng
        hot = key in ("COUGH", "DYSPNEA")
        bp_hi = rng.randint(105, 125) if p["age"] < 40 else rng.randint(118, 150) if p["age"] < 60 else rng.randint(130, 165)
        bp = f"{bp_hi}/{rng.randint(68, 96)} mmHg"
        hr = f"{rng.randint(66, 98)} lần/phút"
        temp = f"{rng.choice([37.4, 37.6, 37.8, 38.0]) if (hot and rng.random() < 0.5) else rng.choice([36.5, 36.6, 36.7, 36.8])}".replace(".", ",") + " °C"
        spo2 = f"{rng.randint(94, 99) if hot else rng.randint(97, 99)}%"
        hist_txt = sc["hist"].format(d=rng.randint(2, 7), c=rng.choice(["chơi thể thao", "đi xe máy", "làm việc"]), h=rng.randint(2, 12),
                                     n=rng.randint(2, 3), w=rng.randint(2, 4), m=rng.randint(1, 4))
        payload = {"overview": ov(sc["reason"], hist_txt, sc["past"], NO_ALLERGY, bp, hr, temp, sc["exam"], sc["dx"], dept, sc["plan"], spo2),
                   "labs": [{"stt": n + 1, "ten": t, "trang_thai": tt} for n, (t, tt) in enumerate(sc["labs"])],
                   "functional": [],
                   "drugs": [{"ten": t, "so_luong": n, "don_vi": u} for t, n, u in sc["drugs"]],
                   "surgery": []}
        snapshots.append(dict(order_id=oid, payload=payload, fetched_at=at))
        oid += 1
        sid += 1
    return orders, studies, reports, history, snapshots, acc_seq, ord_seq, base_acc, base_ord


def validate(orders, studies):
    existing = "".join((MIG / f).read_text(encoding="utf-8") for f in
                       ("V13__reseed_vietnamese_demo_data.sql", "V16__seed_exam_history.sql"))
    for o in orders:
        assert f"'{o['code']}'" not in existing, f"trùng order_code {o['code']}"
    for s in studies:
        assert f"'{s['acc']}'" not in existing, f"trùng accession {s['acc']}"
        if s["uid"]:
            assert s["uid"] not in existing, f"trùng UID {s['uid']}"
    assert len({o["code"] for o in orders}) == 50 and len({s["acc"] for s in studies}) == 50
    from collections import Counter
    c = Counter(s["status"] for s in studies)
    assert set(c) == {"SCHEDULED", "UNREAD", "READING", "READ", "APPROVING", "APPROVED", "CANCELLED"}, c


def n(v):
    return "NULL" if v is None else str(v)


def ts(v):
    return "NULL" if v is None else q(fmt_sql(v))


def sql_text() -> str:
    orders, studies, reports, history, snapshots, acc_seq, ord_seq, base_acc, base_ord = build()
    validate(orders, studies)
    from collections import Counter
    c = Counter(s["status"] for s in studies)
    L, a = [], None
    L_append = L.append
    a = L_append
    a("-- V17: CHỈ ĐỊNH + CA CHỤP CHO 50 BỆNH NHÂN CỦA V14 (2026-12-12) để họ hiện ở worklist. TOÀN BỘ LÀ DỮ LIỆU HƯ CẤU.")
    a(f"--   * Bệnh nhân id 34-83 (V14) mỗi người một chỉ định NGOẠI TRÚ (id {orders[0]['id']}-{orders[-1]['id']}) và một ca chụp (id {studies[0]['id']}-{studies[-1]['id']}),")
    a("--     thời điểm chỉ định = 15-60 phút sau created_at của bệnh nhân. Trạng thái ca trải đủ 7 giá trị: " +
      ", ".join(f"{k} {v}" for k, v in sorted(c.items())) + ".")
    a(f"--   * {len(reports)} báo cáo (DRAFT cho ca READING, FINAL cho READ/APPROVING, APPROVED cho APPROVED), {len(history)} dòng lịch sử trạng thái,")
    a(f"--     {len(snapshots)} snapshot lâm sàng (kèm phiên bản 1). Chỉ INSERT; không sửa V13/V14/V16.")
    a("--   * Kịch bản lâm sàng là mẫu chung (đau đầu, chấn thương sọ não nhẹ, chóng mặt, ho, khó thở, đau thắt lưng, đau hạ sườn phải,")
    a("--     gan nhiễm mỡ, khám sức khỏe) chọn theo tuổi; không phải hồ sơ của người thật. study_instance_uid là UID giả, không có ảnh trong Orthanc.")
    a("--   * Không tạo bed_assignment (chỉ định đều ngoại trú); không có phía HIS nên his-orders.json không đổi.")
    a("--   * Test backend KHÔNG chạy file này (support.SchemaMigrationsAfterSeedConfig.SEED_VERSIONS có 17).")
    a("--   * Sinh bằng database/tools/gen_seed_worklist.py (cùng bộ dữ liệu với Frontend/src/shared/api/mock/seed.ts).")
    a("")
    a("-- ---------------------------------------------------------------- 1. Chỉ định")
    a("INSERT INTO imaging_order (id, order_code, patient_id, visit_code, source, his_order_id, sync_status, ordering_department_id, ordering_doctor_name, patient_class, room, bed, clinical_diagnosis, ordered_at, created_at, updated_at) VALUES")
    rows = []
    for o in orders:
        t = q(fmt_sql(o["at"]))
        rows.append(f"    ({o['id']}, {q(o['code'])}, {o['pid']}, {q(o['visit'])}, 'MANUAL', NULL, 'NOT_SYNCED', {o['dept']}, {q(o['doctor'])}, 'OUTPATIENT', NULL, NULL, {q(o['dx'])}, {t}, {t}, {t})")
    a(",\n".join(rows) + ";")
    a("")
    a("-- ---------------------------------------------------------------- 2. Ca chụp")
    a("INSERT INTO study (id, accession_number, order_id, service_item_id, device_id, status, study_instance_uid, scheduled_at, started_at, completed_at, performed_by_user_id, reading_user_id, approving_user_id, created_at, updated_at) VALUES")
    order_at = {o["id"]: o["at"] for o in orders}
    rows = []
    for s in studies:
        cr = q(fmt_sql(order_at[s["order_id"]]))
        rows.append(f"    ({s['id']}, {q(s['acc'])}, {s['order_id']}, {s['svc']}, {s['dev']}, {q(s['status'])}, {q(s['uid'])}, {ts(s['sched'])}, {ts(s['started'])}, {ts(s['completed'])}, {n(s['performed'])}, {n(s['reader'])}, {n(s['approver'])}, {cr}, {cr})")
    a(",\n".join(rows) + ";")
    a("")
    a("-- ---------------------------------------------------------------- 3. Lịch sử trạng thái (append-only)")
    a("INSERT INTO study_status_history (id, study_id, from_status, to_status, changed_by_user_id, changed_at, reason) VALUES")
    rows = [f"    ({h['id']}, {h['study_id']}, {q(h['frm'])}, {q(h['to'])}, {h['by']}, {q(fmt_sql(h['at']))}, {q(h['reason'])})" for h in history]
    a(",\n".join(rows) + ";")
    a("")
    a("-- ---------------------------------------------------------------- 4. Báo cáo")
    a("INSERT INTO report (id, study_id, version, status, origin, technique, findings, diagnosis, conclusion, recommendation, created_by_user_id, created_at, approved_by_user_id, approved_at) VALUES")
    rows = [f"    ({r['id']}, {r['study_id']}, 1, {q(r['status'])}, 'MANUAL', {q(r['tech'])}, {q(r['find'])}, {q(r['diag'])}, {q(r['concl'])}, {q(r['rec'])}, {r['created_by']}, {q(fmt_sql(r['created_at']))}, {n(r['approved_by'])}, {ts(r['approved_at'])})" for r in reports]
    a(",\n".join(rows) + ";")
    a("")
    a("-- ---------------------------------------------------------------- 5. Snapshot lâm sàng + phiên bản 1")
    a("INSERT INTO clinical_snapshot (order_id, payload, fetched_at, source) VALUES")
    rows = [f"    ({s['order_id']}, CAST({q(json.dumps(s['payload'], ensure_ascii=False, separators=(',', ':')))} AS JSON), {q(fmt_sql(s['fetched_at']))}, 'SEED')" for s in snapshots]
    a(",\n".join(rows) + ";")
    a("")
    a("INSERT INTO clinical_snapshot_version (snapshot_id, version_no, payload, source, edited_at, edited_by, change_note)")
    a("SELECT id, 1, payload, source, fetched_at, NULL, 'Bản gốc'")
    a(f"FROM clinical_snapshot WHERE order_id BETWEEN {orders[0]['id']} AND {orders[-1]['id']};")
    a("")
    a("-- ---------------------------------------------------------------- 6. Bộ đếm số tuần tự (nối tiếp V13/V16; cùng quy ước V9)")
    a("INSERT INTO daily_sequence (seq_key, seq_value) VALUES")
    rows = [f"    ('ACC:{d}', {v})" for d, v in sorted(acc_seq.items()) if v != base_acc.get(d)]
    rows += [f"    ('ORD:PH{d}', {v})" for d, v in sorted(ord_seq.items()) if v != base_ord.get(d)]
    a(",\n".join(rows))
    a("ON DUPLICATE KEY UPDATE seq_value = GREATEST(seq_value, VALUES(seq_value));")
    a("")
    return "\n".join(L)


def ts_blocks() -> str:
    orders, studies, reports, history, snapshots, *_ = build()
    out = ["// ===== IMAGING_ORDERS ====="]
    for o in orders:
        out.append(f"  {{ id: {o['id']}, order_code: '{o['code']}', patient_id: {o['pid']}, visit_code: '{o['visit']}', source: 'MANUAL', his_order_id: null, sync_status: 'NOT_SYNCED', ordering_department_id: {o['dept']}, ordering_doctor_name: {js(o['doctor'])}, patient_class: 'OUTPATIENT', room: null, bed: null, clinical_diagnosis: {js(o['dx'])}, ordered_at: '{fmt_ts(o['at'])}' }},")
    out.append("// ===== STUDIES =====")

    def u(x):
        return "null" if x is None else f"userRef({x})"

    def t(x):
        return "null" if x is None else f"'{fmt_ts(x)}'"

    for s in studies:
        out.append(f"  {{ id: {s['id']}, accession_number: '{s['acc']}', order_id: {s['order_id']}, service_item_id: {s['svc']}, device_id: {s['dev']}, status: '{s['status']}', study_instance_uid: {js(s['uid'])}, scheduled_at: {t(s['sched'])}, started_at: {t(s['started'])}, completed_at: {t(s['completed'])}, due_at: null, performed_by: {u(s['performed'])}, reading_user: {u(s['reader'])}, approving_user: {u(s['approver'])} }},")
    out.append("// ===== REPORTS =====")
    for r in reports:
        out.append(f"  {{ id: {r['id']}, study_id: {r['study_id']}, version: 1, status: '{r['status']}', origin: 'MANUAL', technique: {js(r['tech'])}, findings: {js(r['find'])}, diagnosis: {js(r['diag'])}, conclusion: {js(r['concl'])}, recommendation: {js(r['rec'])}, created_by: {u(r['created_by'])}, created_at: {t(r['created_at'])}, approved_by: {u(r['approved_by'])}, approved_at: {t(r['approved_at'])} }},")
    out.append("// ===== STATUS_HISTORY =====")
    for h in history:
        out.append(f"  {{ id: {h['id']}, study_id: {h['study_id']}, from_status: {js(h['frm'])}, to_status: '{h['to']}', changed_by: userRef({h['by']}), changed_at: '{fmt_ts(h['at'])}', reason: {js(h['reason'])}, note: null }},")
    out.append("// ===== CLINICAL_SNAPSHOTS =====")
    for sn in snapshots:
        out.append(f"  {sn['order_id']}: {js_obj(sn['payload'], 2)},")
    return "\n".join(out) + "\n"


def main():
    sql = sql_text()
    if "--check" in sys.argv:
        cur = OUT_SQL.read_text(encoding="utf-8") if OUT_SQL.exists() else ""
        if cur.replace("\r\n", "\n") != sql.replace("\r\n", "\n"):
            print("V17 LỆCH với script (chạy lại không kèm --check để ghi đè).")
            sys.exit(1)
        print("V17 khớp script.")
        return
    OUT_SQL.write_text(sql, encoding="utf-8", newline="\n")
    print(f"Đã ghi {OUT_SQL.relative_to(ROOT)}")
    if "--ts" in sys.argv:
        out_ts = Path(sys.argv[sys.argv.index("--ts") + 1])
        out_ts.parent.mkdir(parents=True, exist_ok=True)
        out_ts.write_text(ts_blocks(), encoding="utf-8", newline="\n")
        print(f"Đã ghi {out_ts}")


if __name__ == "__main__":
    main()
