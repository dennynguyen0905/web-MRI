package com.vrris.pacs.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.PrintSection;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Report;
import com.vrris.pacs.model.Study;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Vẽ PDF thật bằng font đóng gói sẵn rồi đọc lại chữ từng trang. Không cần Spring hay Docker. File PDF để lại ở
 * target/print-samples để mở xem bằng mắt.
 */
class PdfPrintRendererTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String SIGN_NOTE = "(Ký,ghirõhọtên)";

    private final PdfPrintRenderer renderer = new PdfPrintRenderer(new PdfPrintFonts("classpath:/fonts/print/"));

    @ParameterizedTest
    @EnumSource(PrintSection.class)
    void to_du_du_lieu_nam_gon_mot_trang_va_co_du_khung(PrintSection section) throws IOException {
        List<String> pages = render("du-" + section, section, fullSnapshot(1), report("Mô tả ngắn."));

        assertThat(pages).hasSize(1);
        assertThat(pages.get(0)).contains("VR-RISPACS", "Mãhồsơ:2026103100001", "Mãbệnhnhân:TEST0001",
                "THÔNGTINBỆNHNHÂN", "TRẦNTHỊGIẢĐỊNH", "Inbởi:KTV.NgườiBấmIn", "Mãđốichiếu:2026103100001",
                SIGN_NOTE, "Trang1/1");
    }

    @ParameterizedTest
    @EnumSource(value = PrintSection.class, names = "FUNCTIONAL", mode = EnumSource.Mode.EXCLUDE)
    void khong_co_snapshot_thi_in_cau_bao_va_van_du_khoi_ky(PrintSection section) throws IOException {
        List<String> pages = render("trong-" + section, section, null, null);

        assertThat(pages).hasSize(1);
        assertThat(pages.get(0)).contains("Chưacódữliệu—chờtíchhợpHIS", "BÁCSĨCHỈĐỊNH", "BS.LêVănChỉĐịnh");
    }

    @Test
    void mo_ta_rat_dai_sang_trang_khong_mat_dong_nao_va_khoi_ky_chi_o_trang_cuoi() throws IOException {
        StringBuilder findings = new StringBuilder();
        for (int i = 1; i <= 150; i++) {
            findings.append("Dòng mô tả số ").append(i).append(" kết thúc.\n");
        }
        List<String> pages = render("mo-ta-dai", PrintSection.FUNCTIONAL, null, report(findings.toString()));

        assertThat(pages.size()).isGreaterThan(2);
        String all = String.join("", pages);
        for (int i = 1; i <= 150; i++) {
            assertThat(all).containsOnlyOnce("Dòngmôtảsố" + i + "kếtthúc.");
        }
        assertMultiPageFrame(pages);
    }

    @Test
    void bang_tren_40_dong_lap_tieu_de_cot_va_khong_mat_hang() throws IOException {
        List<String> pages = render("bang-dai", PrintSection.LABS, fullSnapshot(65), null);

        assertThat(pages.size()).isGreaterThan(1);
        String all = String.join("", pages);
        for (int i = 1; i <= 65; i++) {
            assertThat(all).containsOnlyOnce("Xétnghiệmgiảsố" + i + "hết");
        }
        assertThat(pages).allSatisfy(page -> assertThat(page).contains("STTTênxétnghiệmTrạngthái"));
        assertMultiPageFrame(pages);
    }

    /** Quét mọi độ dài quanh ranh giới trang: khối ký không bao giờ đứng một mình hay đè lên nội dung. */
    @Test
    void moi_so_hang_deu_chia_trang_an_toan() throws IOException {
        for (int count = 10; count <= 40; count++) {
            List<String> pages = render(null, PrintSection.LABS, fullSnapshot(count), null);
            assertThat(String.join("", pages)).contains("Xétnghiệmgiảsố" + count + "hết");
            assertThat(pages.get(pages.size() - 1)).as("trang cuoi co noi dung, %d hang", count).contains("Xétnghiệmgiảsố");
            assertMultiPageFrame(pages);
        }
    }

    @Test
    void ky_tu_dac_biet_tieng_viet_va_ky_hieu_in_dung() throws IOException {
        List<String> pages = render("ky-tu", PrintSection.FUNCTIONAL, null,
                report("Đậm độ < 40 HU & > 5 \"mm\" → theo dõi ↑, ☑ đã đối chiếu; Nguyễn Thị Ngọc Ưỡng ệ ỗ ữ ằ"));

        assertThat(pages.get(0)).contains("Đậmđộ<40HU&>5\"mm\"→theodõi↑,☑đãđốichiếu;NguyễnThịNgọcƯỡngệỗữằ");
    }

    @Test
    void thieu_font_thi_bao_503_thay_vi_xuat_pdf_mat_dau() {
        PdfPrintRenderer broken = new PdfPrintRenderer(new PdfPrintFonts("file:/khong/ton/tai/"));

        assertThatThrownBy(() -> broken.render(PrintSheetFactory.build(PrintSection.LABS, source(null, null))))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getStatus().value()).isEqualTo(503);
                    assertThat(e.getCode()).isEqualTo("PRINT_FONT_MISSING");
                });
    }

    /** Đầu trang và số trang ở mọi trang; bảng bệnh nhân chỉ ở trang đầu; khối ký chỉ ở trang cuối. */
    private static void assertMultiPageFrame(List<String> pages) {
        for (int i = 0; i < pages.size(); i++) {
            String page = pages.get(i);
            assertThat(page).contains("Mãhồsơ:2026103100001", "Trang" + (i + 1) + "/" + pages.size());
            assertThat(page.contains("THÔNGTINBỆNHNHÂN")).isEqualTo(i == 0);
            assertThat(page.contains(SIGN_NOTE)).isEqualTo(i == pages.size() - 1);
        }
    }

    /** Vẽ PDF, lưu lại để xem (nếu có tên), trả về chữ của từng trang đã bỏ khoảng trắng. */
    private List<String> render(String name, PrintSection section, ObjectNode snapshot, Report report) throws IOException {
        byte[] pdf = renderer.render(PrintSheetFactory.build(section, source(snapshot, report)));
        if (name != null) {
            Path dir = Files.createDirectories(Path.of("target/print-samples"));
            Files.write(dir.resolve(name + ".pdf"), pdf);
        }
        PdfReader reader = new PdfReader(pdf);
        PdfTextExtractor extractor = new PdfTextExtractor(reader);
        List<String> pages = new ArrayList<>();
        for (int i = 1; i <= reader.getNumberOfPages(); i++) {
            pages.add(extractor.getTextFromPage(i).replaceAll("\\s+", ""));
        }
        reader.close();
        return pages;
    }

    private static ObjectNode fullSnapshot(int labs) {
        ObjectNode root = JSON.createObjectNode();
        root.putObject("overview").put("Huyết áp", "130/80 mmHg").put("Lý do khám", "Đau đầu");
        ArrayNode list = root.putArray("labs");
        for (int i = 1; i <= labs; i++) {
            list.addObject().put("stt", i).put("ten", "Xét nghiệm giả số " + i + " hết").put("trang_thai", "Bình thường");
        }
        root.putArray("drugs").addObject().put("ten", "Paracetamol 500 mg").put("so_luong", 20).put("don_vi", "viên");
        root.putArray("surgery").addObject().put("ten", "Khâu vết thương").put("ngay", "2026-10-31").put("ghi_chu", "Tại chỗ");
        return root;
    }

    private static Report report(String findings) {
        Report report = new Report();
        report.setTechnique("Chụp cắt lớp vi tính sọ não.");
        report.setFindings(findings);
        report.setConclusion("Chưa thấy tổn thương.");
        return report;
    }

    private static PrintSource source(ObjectNode snapshot, Report report) {
        Patient patient = new Patient();
        patient.setPatientCode("TEST0001");
        patient.setFullName("Trần Thị Giả Định");
        patient.setDateOfBirth(LocalDate.of(1958, 3, 15));
        patient.setDobPrecision(DobPrecision.DAY);
        ImagingOrder order = new ImagingOrder();
        order.setOrderCode("PH20261031001");
        order.setOrderingDoctorName("BS. Lê Văn Chỉ Định");
        Study study = new Study();
        study.setAccessionNumber("2026103100001");
        return new PrintSource(patient, study, order, "Khoa Cấp cứu", "Chụp CT sọ não", "Máy CT 01", report,
                "BS. Phạm Thị Đọc Phim", snapshot, "KTV. Người Bấm In",
                Instant.parse("2026-10-31T01:10:00Z"), Instant.parse("2026-12-25T00:57:00Z"));
    }
}
