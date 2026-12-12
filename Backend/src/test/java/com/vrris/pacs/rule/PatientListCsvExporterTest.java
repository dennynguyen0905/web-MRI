package com.vrris.pacs.rule;

import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;
import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.enums.PatientClass;
import com.vrris.pacs.enums.StudyStatus;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class PatientListCsvExporterTest {

    @Test
    void dat_ten_file_theo_ngay_xuat() {
        LocalDate date = LocalDate.of(2026, 11, 7);
        assertThat(PatientListCsvExporter.patientListFileName(date))
                .isEqualTo("danh-sach-benh-nhan_20261107.csv");
        assertThat(PatientListCsvExporter.studyListFileName(date))
                .isEqualTo("danh-sach-ca-chup_20261107.csv");
    }

    @Test
    void xuat_benh_nhan_co_utf8_bom_va_tinh_tuoi_dung_quy_tac_TC09() {
        LocalDate asOf = LocalDate.of(2026, 11, 7);
        List<PatientListCsvExporter.PatientRow> rows = List.of(
                new PatientListCsvExporter.PatientRow(
                        "TEST0001", "HIS0001", "Nguyễn Văn Giả A",
                        LocalDate.of(1958, 1, 1), DobPrecision.YEAR, Gender.M,
                        "GIA0000000001", "0900000001", "Quận 1, TP.HCM",
                        LocalDateTime.of(2026, 10, 31, 8, 30)),
                new PatientListCsvExporter.PatientRow(
                        "TEST0002", null, "Lê Thị Giả B",
                        null, DobPrecision.YEAR, Gender.F,
                        null, null, null,
                        LocalDateTime.of(2026, 10, 31, 9, 0))
        );

        byte[] bytes = PatientListCsvExporter.exportPatients(rows, asOf);
        String csv = new String(bytes, StandardCharsets.UTF_8);

        assertThat(csv).startsWith(PatientListCsvExporter.UTF8_BOM + "STT,Mã bệnh nhân,Mã HIS,Họ tên,");
        // Benh nhan chi co nam sinh -> tuoi xap xi ~68, ngay sinh hien thi 1958
        assertThat(csv).contains("1,TEST0001,HIS0001,Nguyễn Văn Giả A,1958,YEAR,~68,M,GIA0000000001,0900000001,\"Quận 1, TP.HCM\",2026-10-31 08:30");
        // Benh nhan chua co ngay sinh -> tuoi la "—", KHONG bao gio la "0"
        assertThat(csv).contains("2,TEST0002,,Lê Thị Giả B,,YEAR,—,F,,,,2026-10-31 09:00");
    }

    @Test
    void escape_dau_phay_ngoac_kep_va_chan_csv_formula_injection() {
        assertThat(PatientListCsvExporter.escapeCsvCell("Bình thường")).isEqualTo("Bình thường");
        assertThat(PatientListCsvExporter.escapeCsvCell("Khoa CĐHA, Phòng 2"))
                .isEqualTo("\"Khoa CĐHA, Phòng 2\"");
        assertThat(PatientListCsvExporter.escapeCsvCell("Ghi chú \"khẩn\""))
                .isEqualTo("\"Ghi chú \"\"khẩn\"\"\"");
        assertThat(PatientListCsvExporter.escapeCsvCell("=CMD|' /C calc'!A0"))
                .isEqualTo("'=CMD|' /C calc'!A0");
        assertThat(PatientListCsvExporter.escapeCsvCell("+1+1,test"))
                .isEqualTo("\"'+1+1,test\"");
    }

    @Test
    void xuat_danh_sach_ca_chup_worklist_day_du_cot() {
        LocalDate asOf = LocalDate.of(2026, 11, 7);
        List<PatientListCsvExporter.StudyWorklistRow> rows = List.of(
                new PatientListCsvExporter.StudyWorklistRow(
                        "2026103100001", StudyStatus.APPROVED, "PH20261031001", "LSVV001", PatientClass.OUTPATIENT,
                        "TEST0001", "Nguyễn Văn Giả A", LocalDate.of(1990, 5, 10), DobPrecision.DAY,
                        Gender.M, "GIA0000000001", "Chụp cộng hưởng từ sọ não", Modality.MR, "Sọ não",
                        "MRI 1.5T Phòng 1", "BS. Chỉ Định A (giả)", "Đau đầu kéo dài",
                        "Chưa phát hiện bất thường (dữ liệu giả).",
                        LocalDateTime.of(2026, 10, 31, 8, 0),
                        LocalDateTime.of(2026, 10, 31, 8, 15),
                        LocalDateTime.of(2026, 10, 31, 8, 45))
        );

        String csv = new String(PatientListCsvExporter.exportStudies(rows, asOf), StandardCharsets.UTF_8);
        assertThat(csv).startsWith(PatientListCsvExporter.UTF8_BOM + "STT,Mã hồ sơ,Trạng thái,");
        assertThat(csv).contains("2026103100001,APPROVED,PH20261031001,LSVV001,OUTPATIENT,TEST0001,Nguyễn Văn Giả A,1990-05-10,36,M");
        assertThat(csv).contains("Chụp cộng hưởng từ sọ não,MR,Sọ não,MRI 1.5T Phòng 1");
    }

    @Test
    void thieu_do_chinh_xac_ngay_sinh_thi_coi_nhu_DAY_va_o_trong_khong_in_chu_null() {
        LocalDate asOf = LocalDate.of(2026, 11, 7);
        List<PatientListCsvExporter.PatientRow> rows = List.of(
                new PatientListCsvExporter.PatientRow(
                        "TEST0003", "HIS0003", "Trần Thị Giả C",
                        LocalDate.of(1990, 5, 10), null, null,
                        null, null, null,
                        null)
        );

        String csv = new String(PatientListCsvExporter.exportPatients(rows, asOf), StandardCharsets.UTF_8);

        // dob_precision null -> hieu la DAY: ngay sinh in du ngay, tuoi tinh chinh xac (36, khong phai ~36).
        // Giới tính / ngày tạo null -> o trong, khong bao gio la chu "null".
        assertThat(csv).contains("1,TEST0003,HIS0003,Trần Thị Giả C,1990-05-10,DAY,36,,,,,\r\n");
        assertThat(csv).doesNotContain("null");
    }

    @Test
    void xuat_ca_chup_khi_enum_va_moc_thoi_gian_con_trong() {
        List<PatientListCsvExporter.StudyWorklistRow> rows = List.of(
                new PatientListCsvExporter.StudyWorklistRow(
                        "2026103100002", null, "PH20261031002", "LSVV002", null,
                        "TEST0004", "Phạm Văn Giả D", null, null,
                        null, null, "Chụp X-quang", null, null,
                        null, null, null,
                        null, null, null, null)
        );

        String csv = new String(PatientListCsvExporter.exportStudies(rows, LocalDate.of(2026, 11, 7)),
                StandardCharsets.UTF_8);

        // Chua co ngay sinh -> tuoi "—"; enum null -> o trong.
        assertThat(csv).contains("1,2026103100002,,PH20261031002,LSVV002,,TEST0004,Phạm Văn Giả D,,—,,,Chụp X-quang,,,,,,,,,\r\n");
        assertThat(csv).doesNotContain("null");
    }

    @Test
    void formatDob_theo_tung_do_chinh_xac() {
        LocalDate dob = LocalDate.of(1958, 3, 15);

        assertThat(PatientListCsvExporter.formatDob(dob, DobPrecision.MONTH)).isEqualTo("03/1958");
        assertThat(PatientListCsvExporter.formatDob(dob, DobPrecision.YEAR)).isEqualTo("1958");
        assertThat(PatientListCsvExporter.formatDob(dob, DobPrecision.DAY)).isEqualTo("1958-03-15");
        // precision null -> DAY
        assertThat(PatientListCsvExporter.formatDob(dob, null)).isEqualTo("1958-03-15");
        assertThat(PatientListCsvExporter.formatDob(null, DobPrecision.MONTH)).isEmpty();
    }

    @Test
    void formatAge_thieu_do_chinh_xac_tinh_nhu_DAY_va_formatDateTime_null_tra_rong() {
        LocalDate asOf = LocalDate.of(2026, 11, 7);

        assertThat(PatientListCsvExporter.formatAge(LocalDate.of(1990, 5, 10), null, asOf)).isEqualTo("36");
        assertThat(PatientListCsvExporter.formatAge(null, DobPrecision.DAY, asOf)).isEqualTo("—");
        assertThat(PatientListCsvExporter.formatDateTime(null)).isEmpty();
    }

    @Test
    void escape_chan_du_bon_ky_tu_mo_dau_cong_thuc_va_o_null() {
        assertThat(PatientListCsvExporter.escapeCsvCell(null)).isEmpty();
        assertThat(PatientListCsvExporter.escapeCsvCell("")).isEmpty();
        assertThat(PatientListCsvExporter.escapeCsvCell("-2+3")).isEqualTo("'-2+3");
        assertThat(PatientListCsvExporter.escapeCsvCell("@SUM(A1:A9)")).isEqualTo("'@SUM(A1:A9)");
    }

    @Test
    void escape_boc_ngoac_kep_o_co_ky_tu_xuong_dong() {
        assertThat(PatientListCsvExporter.escapeCsvCell("Dòng 1\nDòng 2"))
                .isEqualTo("\"Dòng 1\nDòng 2\"");
        assertThat(PatientListCsvExporter.escapeCsvCell("Dòng 1\rDòng 2"))
                .isEqualTo("\"Dòng 1\rDòng 2\"");
    }
}
