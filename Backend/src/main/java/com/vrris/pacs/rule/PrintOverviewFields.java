package com.vrris.pacs.rule;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Xếp các khóa của clinical_snapshot.overview vào đúng chỗ trên tờ "Kết quả tổng quan khám".
 *
 * Khóa của overview không cố định: dữ liệu mẫu cũ dùng "huyet_ap", dữ liệu nhập trong RIS dùng "Huyết áp", người
 * dùng còn tự thêm mục mới. Khóa nhận ra được thì in dưới nhãn chuẩn; khóa lạ in nguyên tên ở cuối bảng, KHÔNG BỎ.
 * Bản chép đôi của Frontend/src/features/printing/lib/overview.ts.
 */
public final class PrintOverviewFields {

    private static final List<String> VITALS = List.of(
            "Huyết áp", "Nhịp tim", "Nhịp thở", "Nhiệt độ", "SpO2", "Cân nặng/Chiều cao");

    private static final List<String> FIELDS = List.of(
            "Lý do khám", "Bệnh sử", "Tiền sử", "Dị ứng", "Khám lâm sàng", "Khoa khám",
            "Chẩn đoán phiếu khám", "Hướng xử trí");

    private PrintOverviewFields() {
    }

    /** Một nhãn và giá trị đã sẵn sàng để in. */
    public record Field(String label, String value) {
    }

    /** vitals rỗng nghĩa là không có chỉ số nào, bỏ cả mục SINH HIỆU. */
    public record Result(List<Field> vitals, List<Field> fields) {
    }

    /** Xếp các khóa theo thứ tự in; overview giữ nguyên thứ tự khóa của nguồn. */
    public static Result arrange(Map<String, String> overview) {
        Map<String, String> known = new LinkedHashMap<>();
        List<Field> unknown = new ArrayList<>();
        overview.forEach((key, value) -> {
            String label = labelOf(key);
            // Hai khóa cùng quy về một nhãn thì khóa sau in riêng với tên gốc, không ghi đè khóa trước.
            if (label == null || known.putIfAbsent(label, PrintText.orDash(value)) != null) {
                unknown.add(new Field(PrintText.orDash(key), PrintText.orDash(value)));
            }
        });

        boolean hasVitals = VITALS.stream().anyMatch(v -> !PrintText.MISSING.equals(known.getOrDefault(v, PrintText.MISSING)));
        List<Field> vitals = hasVitals
                ? VITALS.stream().map(v -> new Field(v, known.getOrDefault(v, PrintText.MISSING))).toList()
                : List.of();
        List<Field> fields = new ArrayList<>();
        FIELDS.stream().filter(known::containsKey).forEach(f -> fields.add(new Field(f, known.get(f))));
        fields.addAll(unknown);
        return new Result(vitals, List.copyOf(fields));
    }

    private static String labelOf(String key) {
        String folded = PrintText.fold(key);
        for (List<String> group : Arrays.asList(VITALS, FIELDS)) {
            for (String label : group) {
                if (PrintText.fold(label).equals(folded)) {
                    return label;
                }
            }
        }
        return null;
    }
}
