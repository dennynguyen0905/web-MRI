package com.vrris.pacs.service.impl;

import com.vrris.pacs.exception.ApiException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/** Phủ nhánh bảng dữ liệu, giá trị rỗng, font dự phòng và font hỏng của PdfPrintRenderer. */
class PdfPrintRendererBranchTest {

    private static final List<String> SYSTEM_FONTS = List.of(
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/TTF/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
            "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
            "C:/Windows/Fonts/segoeui.ttf",
            "C:/Windows/Fonts/arial.ttf");

    private static boolean hasSystemFont() {
        return SYSTEM_FONTS.stream().anyMatch(p -> Files.isReadable(Path.of(p)));
    }

    private static boolean isPdf(byte[] pdf) {
        return pdf.length > 5 && new String(pdf, 0, 5, StandardCharsets.US_ASCII).equals("%PDF-");
    }

    @Test
    void font_cau_hinh_rong_dung_font_he_thong_va_in_bang_co_o_null() {
        assumeTrue(hasSystemFont(), "May chay test chua co font TTF Unicode - bo qua");
        PdfPrintRenderer renderer = new PdfPrintRenderer("  ");

        byte[] pdf = renderer.render(
                "Thuoc",
                List.of(new PdfPrintRenderer.Line("Ho ten", "Nguyen Van Gia"), new PdfPrintRenderer.Line("BHXH", null),
                        new PdfPrintRenderer.Line("Ma LSVV", " ")),
                List.of(),
                new PdfPrintRenderer.Table(List.of("Ten", "So luong"),
                        List.of(List.of("Paracetamol", "10"), Arrays.asList("Vitamin C", null))),
                "Khong co du lieu",
                "Nguoi in: ktv");

        assertThat(isPdf(pdf)).isTrue();
    }

    @Test
    void font_null_va_co_ca_noi_dung_lan_bang() {
        assumeTrue(hasSystemFont(), "May chay test chua co font TTF Unicode - bo qua");
        PdfPrintRenderer renderer = new PdfPrintRenderer(null);

        byte[] withBoth = renderer.render(
                "Tong quan",
                List.of(new PdfPrintRenderer.Line("Ho ten", "Nguyen Van Gia")),
                List.of(new PdfPrintRenderer.Line("Mach", "80")),
                new PdfPrintRenderer.Table(List.of("Ten"), List.of(List.of("Xet nghiem"))),
                "Khong co du lieu",
                "Nguoi in: ktv");
        byte[] bodyOnlyEmptyTable = renderer.render(
                "Tong quan",
                List.of(),
                List.of(new PdfPrintRenderer.Line("Mach", "80")),
                new PdfPrintRenderer.Table(List.of("Ten"), List.of()),
                "Khong co du lieu",
                "Nguoi in: ktv");
        byte[] nothing = renderer.render("Tong quan", List.of(), List.of(), null, "Khong co du lieu", "Nguoi in");

        assertThat(isPdf(withBoth)).isTrue();
        assertThat(isPdf(bodyOnlyEmptyTable)).isTrue();
        assertThat(isPdf(nothing)).isTrue();
        assertThat(withBoth.length).isGreaterThan(nothing.length);
    }

    @Test
    void file_font_cau_hinh_hong_tra_503_khong_dung_font_khac(@TempDir Path dir) throws IOException {
        Path broken = dir.resolve("hong.ttf");
        Files.writeString(broken, "day khong phai la font");
        PdfPrintRenderer renderer = new PdfPrintRenderer(broken.toString());

        assertThatThrownBy(() -> renderer.render("X", List.of(), List.of(), null, "note", "footer"))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> {
                    assertThat(((ApiException) e).getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(((ApiException) e).getCode()).isEqualTo("PRINT_FONT_MISSING");
                });
    }
}
