package com.vrris.pacs.service.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;
import com.vrris.pacs.enums.PrintSection;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Report;
import com.vrris.pacs.rule.AgeCalculator;
import com.vrris.pacs.rule.HospitalTime;
import com.vrris.pacs.rule.PrintDocumentNaming;
import com.vrris.pacs.rule.PrintOverviewFields;
import com.vrris.pacs.rule.PrintOverviewFields.Field;
import com.vrris.pacs.rule.PrintText;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Dựng nội dung phiếu in từ dữ liệu đã nạp: nhãn, thứ tự, định dạng giá trị, người ký.
 *
 * Bản chép đôi của Frontend/src/features/printing/lib/sheet.ts. Không vẽ gì ở đây, xem PdfPrintRenderer.
 */
final class PrintSheetFactory {

    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("MM/yyyy");
    private static final DateTimeFormatter YEAR = DateTimeFormatter.ofPattern("yyyy");
    private static final Pattern ISO_DATE = Pattern.compile("^(\\d{4})-(\\d{2})-(\\d{2})$");
    private static final double INDEX_WIDTH = 12;

    private PrintSheetFactory() {
    }

    /** Dựng một tờ phiếu cho một phần in. */
    static PrintSheet build(PrintSection section, PrintSource source) {
        String formCode = PrintDocumentNaming.formCode(section);
        String accession = PrintText.orDash(source.study().getAccessionNumber());
        return new PrintSheet(
                formCode,
                PrintDocumentNaming.title(section),
                accession,
                PrintText.orDash(source.patient().getPatientCode()),
                patientFields(source),
                sections(section, source),
                signature(section, source),
                PrintText.orDash(source.printedBy()),
                HospitalTime.stamp(source.printedAt()),
                // Chỉ các mã đối chiếu: không đưa họ tên, ngày sinh, mã BHXH hay URL vào mã QR.
                String.join("|", accession, PrintText.orDash(source.order().getOrderCode()), formCode));
    }

    private static List<Field> patientFields(PrintSource source) {
        Patient patient = source.patient();
        ImagingOrder order = source.order();
        return List.of(
                field("Họ tên", patient.getFullName() == null ? null : patient.getFullName().toUpperCase(Locale.ROOT)),
                field("Mã bệnh nhân", patient.getPatientCode()),
                field("Ngày sinh / Tuổi", birthAndAge(patient, HospitalTime.dateOf(source.printedAt()))),
                field("Giới tính", genderLabel(patient.getGender())),
                field("Mã BHXH", patient.getSocialInsuranceNo()),
                field("Mã LSVV", order.getVisitCode()),
                field("Mã phiếu", order.getOrderCode()),
                field("Khoa chỉ định", source.departmentName()),
                field("Bác sĩ chỉ định", order.getOrderingDoctorName()),
                field("Thời gian chỉ định", HospitalTime.stamp(source.orderedAt())),
                field("Chỉ định", source.serviceName()));
    }

    private static List<PrintSheet.Section> sections(PrintSection section, PrintSource source) {
        JsonNode snapshot = source.snapshot();
        return switch (section) {
            case OVERVIEW -> overview(node(snapshot, "overview"));
            case FUNCTIONAL -> functional(source);
            case LABS -> List.of(table("DANH SÁCH XÉT NGHIỆM", node(snapshot, "labs"), List.of(
                    new PrintSheet.Column("STT", INDEX_WIDTH, true),
                    new PrintSheet.Column("Tên xét nghiệm", null, false),
                    new PrintSheet.Column("Trạng thái", 36d, false)),
                    (item, index) -> List.of(value(item, "stt"), value(item, "ten"), value(item, "trang_thai"))));
            case DRUGS -> List.of(table("DANH MỤC THUỐC / VẬT TƯ", node(snapshot, "drugs"), List.of(
                    new PrintSheet.Column("STT", INDEX_WIDTH, true),
                    new PrintSheet.Column("Tên thuốc / vật tư", null, false),
                    new PrintSheet.Column("Số lượng", 28d, true),
                    new PrintSheet.Column("Đơn vị", 28d, false)),
                    (item, index) -> List.of(index, value(item, "ten"), value(item, "so_luong"), value(item, "don_vi"))));
            case SURGERY -> List.of(table("DANH SÁCH PHẪU THUẬT / THỦ THUẬT", node(snapshot, "surgery"), List.of(
                    new PrintSheet.Column("STT", INDEX_WIDTH, true),
                    new PrintSheet.Column("Phẫu thuật / thủ thuật", null, false),
                    new PrintSheet.Column("Ngày thực hiện", 32d, true),
                    new PrintSheet.Column("Ghi chú", 50d, false)),
                    (item, index) -> List.of(index, value(item, "ten"), dayFirst(value(item, "ngay")),
                            value(item, "ghi_chu"))));
        };
    }

    private static List<PrintSheet.Section> overview(JsonNode overview) {
        String fieldsHeading = "KHÁM VÀ CHẨN ĐOÁN";
        Map<String, String> entries = new LinkedHashMap<>();
        if (overview != null && overview.isObject()) {
            overview.fields().forEachRemaining(e -> entries.put(e.getKey(), text(e.getValue())));
        }
        PrintOverviewFields.Result arranged = PrintOverviewFields.arrange(entries);
        List<PrintSheet.Section> out = new ArrayList<>();
        if (!arranged.vitals().isEmpty()) {
            out.add(new PrintSheet.Vitals("SINH HIỆU", arranged.vitals()));
        }
        if (!arranged.fields().isEmpty()) {
            out.add(new PrintSheet.Fields(fieldsHeading, arranged.fields()));
        }
        return out.isEmpty() ? List.of(new PrintSheet.Empty(fieldsHeading)) : List.copyOf(out);
    }

    private static List<PrintSheet.Section> functional(PrintSource source) {
        Report report = source.report();
        return List.of(
                new PrintSheet.Fields("THÔNG TIN DỊCH VỤ", List.of(
                        field("Tên dịch vụ", source.serviceName()),
                        field("Máy chụp", source.deviceName()),
                        field("Chẩn đoán", report.getDiagnosis()))),
                new PrintSheet.Boxes("KẾT QUẢ", List.of(
                        field("KỸ THUẬT", report.getTechnique()),
                        field("MÔ TẢ", report.getFindings()),
                        field("KẾT LUẬN", report.getConclusion()),
                        field("KHUYẾN NGHỊ", report.getRecommendation()))));
    }

    /** Cách lấy các ô của một hàng từ một phần tử JSON và số thứ tự tự đánh. */
    @FunctionalInterface
    private interface RowReader {
        List<String> read(JsonNode item, String index);
    }

    private static PrintSheet.Section table(String heading, JsonNode array, List<PrintSheet.Column> columns,
                                            RowReader reader) {
        if (array == null || !array.isArray() || array.isEmpty()) {
            return new PrintSheet.Empty(heading);
        }
        List<List<String>> rows = new ArrayList<>();
        for (JsonNode item : array) {
            rows.add(reader.read(item, String.valueOf(rows.size() + 1)));
        }
        return new PrintSheet.Table(heading, columns, List.copyOf(rows));
    }

    /** Người ký chịu trách nhiệm nội dung của tờ, KHÔNG phải người đang bấm in. */
    private static PrintSheet.Signature signature(PrintSection section, PrintSource source) {
        String date = HospitalTime.signDate(source.printedAt());
        return section == PrintSection.FUNCTIONAL
                ? new PrintSheet.Signature(date, "BÁC SĨ ĐỌC KẾT QUẢ", PrintText.orDash(source.reportAuthor()))
                : new PrintSheet.Signature(date, "BÁC SĨ CHỈ ĐỊNH", PrintText.orDash(source.order().getOrderingDoctorName()));
    }

    /** Ngày sinh theo đúng độ chính xác đã biết, kèm tuổi; không có ngày sinh thì null, không bao giờ ra "0 tuổi". */
    private static String birthAndAge(Patient patient, LocalDate today) {
        LocalDate dob = patient.getDateOfBirth();
        if (dob == null) {
            return null;
        }
        DobPrecision precision = patient.getDobPrecision();
        String birth = switch (precision) {
            case DAY -> DAY.format(dob);
            case MONTH -> MONTH.format(dob);
            case YEAR -> YEAR.format(dob);
        };
        return dob.isAfter(today) ? birth
                : "%s (%s tuổi)".formatted(birth, AgeCalculator.calculate(dob, precision, today).format());
    }

    private static String genderLabel(Gender gender) {
        if (gender == null) {
            return null;
        }
        return switch (gender) {
            case M -> "Nam";
            case F -> "Nữ";
            case O -> "Khác";
            case U -> null;
        };
    }

    private static Field field(String label, String value) {
        return new Field(label, PrintText.orDash(value));
    }

    private static JsonNode node(JsonNode root, String name) {
        return root == null ? null : root.get(name);
    }

    private static String value(JsonNode item, String name) {
        return PrintText.orDash(text(item.get(name)));
    }

    /** Chữ của một giá trị JSON; số in gọn (20, không phải 20.0). */
    private static String text(JsonNode node) {
        if (node == null || node.isNull()) {
            return null;
        }
        if (node.isNumber()) {
            return node.decimalValue().stripTrailingZeros().toPlainString();
        }
        return node.isTextual() ? node.textValue() : node.toString();
    }

    /** yyyy-MM-dd thành dd/MM/yyyy; dạng khác giữ nguyên. */
    private static String dayFirst(String value) {
        Matcher m = ISO_DATE.matcher(value);
        return m.matches() ? "%s/%s/%s".formatted(m.group(3), m.group(2), m.group(1)) : value;
    }
}
