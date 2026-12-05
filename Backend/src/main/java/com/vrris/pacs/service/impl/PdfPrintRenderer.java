package com.vrris.pacs.service.impl;

import com.lowagie.text.Document;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfWriter;
import com.vrris.pacs.exception.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/**
 * Dựng file PDF cho một phần của phiếu in.
 *
 * Về FONT: các font có sẵn trong PDF (Helvetica...) dùng bảng mã WinAnsi, KHÔNG có dấu tiếng Việt,
 * nên phải nhúng một font TTF Unicode. Thứ tự tìm: đường dẫn trong cấu hình app.print.font-path nếu
 * có, rồi các đường dẫn phổ biến trên Linux và Windows. Không tìm thấy thì trả 503 kèm hướng dẫn,
 * TUYỆT ĐỐI không âm thầm xuất PDF mất dấu — phiếu kết quả sai dấu tiếng Việt là sai nội dung y tế.
 */
@Component
public class PdfPrintRenderer {

    private static final Logger log = LoggerFactory.getLogger(PdfPrintRenderer.class);

    private static final String[] FALLBACK_FONTS = {
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/TTF/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
            "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
            "C:/Windows/Fonts/segoeui.ttf",
            "C:/Windows/Fonts/arial.ttf",
    };

    private final String configuredFontPath;

    /** Khởi tạo với đường dẫn font Unicode được cấu hình, nếu có. */
    public PdfPrintRenderer(@Value("${app.print.font-path:}") String configuredFontPath) {
        this.configuredFontPath = configuredFontPath;
    }

    /** Một dòng "nhãn : giá trị" trong phiếu. */
    public record Line(String label, String value) {
    }

    /** Một bảng trong phiếu, dùng cho danh sách xét nghiệm, đơn thuốc... */
    public record Table(List<String> headers, List<List<String>> rows) {
    }

    /**
     * Dựng một file PDF phiếu in hoàn chỉnh: tiêu đề, thông tin bệnh nhân, nội dung, bảng, chân trang.
     *
     * @param title      tiêu đề phiếu, tức tên phần in
     * @param patient    khối thông tin bệnh nhân
     * @param body       nội dung dạng "nhãn : giá trị"; rỗng thì in ghi chú chưa có dữ liệu
     * @param table      bảng kèm theo, có thể null
     * @param emptyNote  ghi chú khi không có dữ liệu
     * @param footer     dòng chân trang: người in, thời điểm in
     */
    public byte[] render(String title, List<Line> patient, List<Line> body, Table table,
                         String emptyNote, String footer) {
        BaseFont base = loadBaseFont();
        Font h1 = new Font(base, 14, Font.BOLD);
        Font h2 = new Font(base, 11, Font.BOLD);
        Font normal = new Font(base, 10, Font.NORMAL);
        Font small = new Font(base, 8, Font.NORMAL);
        Font italic = new Font(base, 10, Font.ITALIC);

        Document document = new Document(PageSize.A4, 48, 48, 48, 48);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        PdfWriter.getInstance(document, out);
        document.open();

        Paragraph heading = new Paragraph("PHIEU KET QUA — " + title.toUpperCase(), h1);
        heading.setAlignment(Element.ALIGN_CENTER);
        document.add(heading);

        Paragraph sub = new Paragraph(
                "VR-RIS PACS · Du lieu gia phuc vu do an, khong dung cho muc dich lam sang", small);
        sub.setAlignment(Element.ALIGN_CENTER);
        sub.setSpacingAfter(14f);
        document.add(sub);

        document.add(section("THONG TIN BENH NHAN", h2));
        document.add(lineTable(patient, normal));

        document.add(section(title.toUpperCase(), h2));
        if (body.isEmpty() && (table == null || table.rows().isEmpty())) {
            Paragraph note = new Paragraph(emptyNote, italic);
            note.setSpacingBefore(4f);
            document.add(note);
        } else {
            if (!body.isEmpty()) {
                document.add(lineTable(body, normal));
            }
            if (table != null && !table.rows().isEmpty()) {
                document.add(dataTable(table, normal, h2));
            }
        }

        Paragraph foot = new Paragraph(footer, small);
        foot.setSpacingBefore(22f);
        document.add(foot);

        document.close();
        return out.toByteArray();
    }

    /** Một đoạn tiêu đề phần trong phiếu, có khoảng cách trên dưới chuẩn. */
    private Paragraph section(String text, Font font) {
        Paragraph p = new Paragraph(text, font);
        p.setSpacingBefore(12f);
        p.setSpacingAfter(4f);
        return p;
    }

    /** Bảng hai cột dạng "nhãn : giá trị" không viền, dùng cho các khối thông tin. */
    private PdfPTable lineTable(List<Line> lines, Font font) {
        PdfPTable table = new PdfPTable(new float[]{1f, 2.2f});
        table.setWidthPercentage(100);
        for (Line line : lines) {
            table.addCell(borderless(line.label(), font));
            table.addCell(borderless(line.value() == null || line.value().isBlank() ? "—" : line.value(), font));
        }
        return table;
    }

    /** Một ô không viền; giá trị rỗng thay bằng dấu gạch ngang. */
    private PdfPCell borderless(String text, Font font) {
        PdfPCell cell = new PdfPCell(new Paragraph(text, font));
        cell.setBorder(com.lowagie.text.Rectangle.NO_BORDER);
        cell.setPaddingBottom(3f);
        return cell;
    }

    /** Bảng dự liệu nhiều cột kèm dòng tiêu đề. */
    private PdfPTable dataTable(Table data, Font normal, Font header) {
        PdfPTable table = new PdfPTable(data.headers().size());
        table.setWidthPercentage(100);
        table.setSpacingBefore(6f);
        for (String h : data.headers()) {
            PdfPCell cell = new PdfPCell(new Paragraph(h, header));
            cell.setPadding(5f);
            table.addCell(cell);
        }
        for (List<String> row : data.rows()) {
            for (String value : row) {
                PdfPCell cell = new PdfPCell(new Paragraph(value == null ? "—" : value, normal));
                cell.setPadding(5f);
                table.addCell(cell);
            }
        }
        return table;
    }

    /**
     * Tìm và nạp font Unicode theo thứ tự ưu tiên: đường dẫn được cấu hình, rồi các đường dẫn hệ thống.
     * Không có font nào dùng được thì trả 503.
     */
    private BaseFont loadBaseFont() {
        // Đã cấu hình app.print.font-path tức là chỉ định rõ font nào: không âm thầm dùng font khác,
        // vì font sai có thể ra phiếu mất dấu tiếng Việt mà không ai biết.
        List<String> candidates = new ArrayList<>();
        if (configuredFontPath != null && !configuredFontPath.isBlank()) {
            candidates.add(configuredFontPath);
        } else {
            candidates.addAll(List.of(FALLBACK_FONTS));
        }

        for (String candidate : candidates) {
            Path path = Path.of(candidate);
            if (!Files.isReadable(path)) {
                continue;
            }
            try {
                return BaseFont.createFont(candidate, BaseFont.IDENTITY_H, BaseFont.EMBEDDED);
            } catch (Exception e) {
                log.warn("Khong nap duoc font {} cho phieu in: {}", candidate, e.getMessage());
            }
        }

        throw new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "PRINT_FONT_MISSING",
                "May chu chua co font Unicode de dung phieu PDF tieng Viet. "
                        + "Cai font (vi du: apk add ttf-dejavu / apt install fonts-dejavu-core) "
                        + "hoac dat app.print.font-path toi mot file .ttf.");
    }
}
