package com.vrris.pacs.service.impl;

import com.vrris.pacs.rule.PrintOverviewFields.Field;

import java.util.List;

/**
 * Nội dung hoàn chỉnh của một phần phiếu in, chưa gắn với cách vẽ: chỉ có chữ, nhãn và thứ tự.
 *
 * Đường in của trình duyệt có mô hình cùng hình dạng (Frontend/src/features/printing/lib/sheet.ts);
 * doc/mau-in/doi-chieu-hai-duong-in.json khóa hai bên cho ra cùng nội dung.
 *
 * @param patient bảng THÔNG TIN BỆNH NHÂN: từng cặp ô trái/phải theo thứ tự, ô cuối (Chỉ định) chiếm cả hàng
 */
record PrintSheet(
        String formCode,
        String title,
        String accessionNumber,
        String patientCode,
        List<Field> patient,
        List<Section> sections,
        Signature signature,
        String printedBy,
        String printedAt,
        String qrContent
) {

    static final String PATIENT_HEADING = "THÔNG TIN BỆNH NHÂN";
    static final String NO_DATA = "Chưa có dữ liệu — chờ tích hợp HIS";

    /** Khối ký: ngày in, chức danh và người chịu trách nhiệm nội dung (không phải người bấm in). */
    record Signature(String date, String role, String name) {
    }

    /** Một cột của bảng; widthMm null là cột co giãn. */
    record Column(String title, Double widthMm, boolean centered) {
    }

    /** Một mục nội dung có tiêu đề riêng. */
    sealed interface Section {
        String heading();
    }

    /** Bảng một hàng các chỉ số, nhãn trên và giá trị dưới. */
    record Vitals(String heading, List<Field> cells) implements Section {
    }

    /** Bảng hai cột nhãn và giá trị. */
    record Fields(String heading, List<Field> rows) implements Section {
    }

    /** Bảng danh sách có hàng tiêu đề cột. */
    record Table(String heading, List<Column> columns, List<List<String>> rows) implements Section {
    }

    /** Các khối chữ dài, mỗi khối một tiêu đề nhỏ và một ô viền. */
    record Boxes(String heading, List<Field> boxes) implements Section {
    }

    /** Mục chưa có dữ liệu. */
    record Empty(String heading) implements Section {
    }
}
