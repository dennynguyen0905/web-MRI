package com.vrris.pacs.service.impl;

import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.rule.PrintOverviewFields.Field;
import com.vrris.pacs.service.impl.PdfPrintFonts.Face;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Phủ từng kiểu mục nội dung và các nhánh nạp font (thư mục ngoài, thiếu file, file hỏng) của phần dựng PDF. */
class PdfPrintRendererBranchTest {

    private static final Map<Face, String> FONT_FILES = Map.of(
            Face.REGULAR, "OpenSans-Regular.ttf", Face.BOLD, "OpenSans-Bold.ttf",
            Face.ITALIC, "OpenSans-Italic.ttf", Face.SYMBOLS, "PrintSymbols.ttf");

    private static PrintSheet sheet(PrintSheet.Section... sections) {
        return new PrintSheet("KQ-00", "PHIẾU THỬ", "2026103100001", "TEST0001",
                List.of(new Field("Họ tên", "TRẦN THỊ GIẢ ĐỊNH"), new Field("Mã bệnh nhân", "TEST0001"),
                        new Field("Chỉ định", "—")),
                List.of(sections),
                new PrintSheet.Signature("Ngày 31 tháng 10 năm 2026", "BÁC SĨ CHỈ ĐỊNH", "BS. Lê Văn Chỉ Định"),
                "KTV. Người Bấm In", "31/10/2026 10:00", "2026103100001|TEST|KQ-00");
    }

    private static String textOf(byte[] pdf) throws IOException {
        PdfReader reader = new PdfReader(pdf);
        PdfTextExtractor extractor = new PdfTextExtractor(reader);
        StringBuilder out = new StringBuilder();
        for (int i = 1; i <= reader.getNumberOfPages(); i++) {
            out.append(extractor.getTextFromPage(i).replaceAll("\\s+", ""));
        }
        reader.close();
        return out.toString();
    }

    /** Chép bộ font đóng gói ra thư mục ngoài, đúng cách app.print.font-location trỏ tới một thư mục trên máy chủ. */
    private static void copyFonts(Path dir) throws IOException {
        for (String name : FONT_FILES.values()) {
            try (InputStream in = new ClassPathResource("fonts/print/" + name).getInputStream()) {
                Files.copy(in, dir.resolve(name));
            }
        }
    }

    private static PdfPrintRenderer rendererAt(Path dir) {
        // toUri() của thư mục có dấu / ở cuối; bỏ đi để phủ nhánh tự thêm dấu /.
        return new PdfPrintRenderer(new PdfPrintFonts(dir.toUri().toString().replaceAll("/$", "")));
    }

    @Test
    void ve_du_moi_kieu_muc_noi_dung_bang_font_o_thu_muc_ngoai(@TempDir Path dir) throws IOException {
        copyFonts(dir);

        String text = textOf(rendererAt(dir).render(sheet(
                new PrintSheet.Vitals("SINH HIỆU", List.of(new Field("Huyết áp", "130/80"), new Field("SpO2", "—"))),
                new PrintSheet.Fields("KHÁM", List.of(new Field("Lý do khám", "Đau đầu"))),
                new PrintSheet.Table("DANH MỤC", List.of(new PrintSheet.Column("Tên thuốc", null, false),
                        new PrintSheet.Column("Số lượng", 28d, true)), List.of(List.of("Vitamin C", "—"))),
                new PrintSheet.Boxes("KẾT QUẢ", List.of(new Field("KẾT LUẬN", "Bình thường"))),
                new PrintSheet.Empty("PHẦN TRỐNG"))));

        assertThat(text).contains("SINHHIỆU", "130/80", "Lýdokhám", "Đauđầu", "Tênthuốc", "VitaminC",
                "KẾTLUẬN", "Bìnhthường", "PHẦNTRỐNG", "Chưacódữliệu—chờtíchhợpHIS");
    }

    @Test
    void khong_co_muc_noi_dung_nao_van_ra_phieu_co_khoi_ky() throws IOException {
        String text = textOf(new PdfPrintRenderer(new PdfPrintFonts("classpath:/fonts/print/")).render(sheet()));

        assertThat(text).contains("TRẦNTHỊGIẢĐỊNH", "BS.LêVănChỉĐịnh");
    }

    @ParameterizedTest
    @EnumSource(Face.class)
    void mot_file_font_hong_tra_503_khong_dung_font_khac(Face face, @TempDir Path dir) throws IOException {
        copyFonts(dir);
        Files.writeString(dir.resolve(FONT_FILES.get(face)), "day khong phai la font");

        assertFontMissing(rendererAt(dir));
    }

    @ParameterizedTest
    @EnumSource(Face.class)
    void thieu_mot_file_font_tra_503(Face face, @TempDir Path dir) throws IOException {
        copyFonts(dir);
        Files.delete(dir.resolve(FONT_FILES.get(face)));

        assertFontMissing(rendererAt(dir));
    }

    private static void assertFontMissing(PdfPrintRenderer renderer) {
        assertThatThrownBy(() -> renderer.render(sheet()))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(e.getCode()).isEqualTo("PRINT_FONT_MISSING");
                });
    }
}
