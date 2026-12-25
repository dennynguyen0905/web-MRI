package com.vrris.pacs.service.impl;

import com.lowagie.text.Document;
import com.lowagie.text.Rectangle;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.PdfWriter;
import com.vrris.pacs.rule.PrintPagination;
import com.vrris.pacs.rule.PrintPagination.Slice;
import com.vrris.pacs.service.impl.PdfPageCanvas.Style;
import com.vrris.pacs.service.impl.PdfPrintFonts.Face;
import com.vrris.pacs.service.impl.PdfSheetBody.Block;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.util.List;
import java.util.Map;

import static com.vrris.pacs.service.impl.PrintMetrics.BODY_BOTTOM;
import static com.vrris.pacs.service.impl.PrintMetrics.LEFT;
import static com.vrris.pacs.service.impl.PrintMetrics.MM;
import static com.vrris.pacs.service.impl.PrintMetrics.NEXT_BODY_TOP;
import static com.vrris.pacs.service.impl.PrintMetrics.RIGHT;
import static com.vrris.pacs.service.impl.PrintMetrics.RULE;
import static com.vrris.pacs.service.impl.PrintMetrics.WIDTH;

/**
 * Vẽ một tờ phiếu in thành file PDF: khung dùng chung của mọi phần (đầu trang, tiêu đề, bảng bệnh nhân, khối in và
 * ký, chân trang) và các trang nội dung.
 *
 * Hình thức theo mẫu đã duyệt doc/mau-in/Mau-phieu-in-thiet-ke-lai.pdf. Nội dung do PrintSheetFactory dựng, cách
 * chia trang ở rule.PrintPagination, các mục nội dung ở PdfSheetBody, font ở PdfPrintFonts.
 */
@Component
class PdfPrintRenderer {

    private static final Style BRAND = new Style(Face.BOLD, 13, 0.04);
    private static final Style BRAND_NOTE = new Style(Face.REGULAR, 7.8);
    private static final Style CODE = new Style(Face.BOLD, 6.8);
    private static final Style TITLE = new Style(Face.BOLD, 17);
    private static final Style FORM = new Style(Face.BOLD, 8, 0.16);
    private static final Style PRINTED = new Style(Face.BOLD, 7.8);
    private static final Style PRINTED_NOTE = new Style(Face.ITALIC, 7.2);
    private static final Style SIGN_DATE = new Style(Face.ITALIC, 8.4);
    private static final Style SIGN_ROLE = new Style(Face.BOLD, 8.8, 0.03);
    private static final Style SIGN_NOTE = new Style(Face.ITALIC, 7.6);
    private static final Style SIGN_NAME = new Style(Face.BOLD, 8.8);
    private static final Style FOOTER = new Style(Face.ITALIC, 7.6);
    private static final Style PAGE_NUMBER = new Style(Face.BOLD, 7.6);

    private final PdfPrintFonts printFonts;

    PdfPrintRenderer(PdfPrintFonts printFonts) {
        this.printFonts = printFonts;
    }

    /** Dựng file PDF của một tờ phiếu; số trang đánh riêng cho từng tờ. */
    byte[] render(PrintSheet sheet) {
        Map<Face, BaseFont> fonts = printFonts.load();
        List<Block> patient = PdfSheetBody.patient(sheet, fonts);
        List<Block> blocks = PdfSheetBody.sections(sheet, fonts);
        double patientTop = PrintMetrics.TITLE_TOP + 20.4 + MM + 11.6 + 3 * MM;
        double bodyTop = patientTop + patient.stream().mapToDouble(b -> b.row().height(0, b.row().lines().size())).sum();
        List<List<Slice>> pages = PrintPagination.paginate(blocks.stream().map(Block::row).toList(),
                BODY_BOTTOM - bodyTop, BODY_BOTTOM - NEXT_BODY_TOP, PrintMetrics.SIGN_RESERVE);

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Document document = new Document(
                new Rectangle((float) PrintMetrics.PAGE_WIDTH, (float) PrintMetrics.PAGE_HEIGHT), 0, 0, 0, 0);
        PdfWriter writer = PdfWriter.getInstance(document, out);
        // Không đưa tên hay mã bệnh nhân vào metadata của file.
        document.addTitle(sheet.title());
        document.addCreator("VR-RIS PACS");
        document.open();
        PdfPageCanvas canvas = new PdfPageCanvas(writer.getDirectContent(), fonts);
        for (int i = 0; i < pages.size(); i++) {
            if (i > 0) {
                document.newPage();
            }
            header(canvas, sheet);
            if (i == 0) {
                title(canvas, sheet);
                paintAll(canvas, patient, patientTop);
            }
            paintSlices(canvas, blocks, pages.get(i), i == 0 ? bodyTop : NEXT_BODY_TOP, i > 0);
            if (i == pages.size() - 1) {
                signature(canvas, sheet, fonts);
            }
            footer(canvas, i + 1, pages.size());
        }
        document.close();
        return out.toByteArray();
    }

    private static void paintAll(PdfPageCanvas canvas, List<Block> blocks, double top) {
        double y = top;
        for (Block block : blocks) {
            int count = block.row().lines().size();
            PdfSheetBody.paint(canvas, block, 0, count, y);
            y += block.row().height(0, count);
        }
    }

    private static void paintSlices(PdfPageCanvas canvas, List<Block> blocks, List<Slice> slices, double top,
                                    boolean continued) {
        double y = top;
        for (int i = 0; i < slices.size(); i++) {
            Slice slice = slices.get(i);
            Block block = blocks.get(slice.row());
            if (slice.from() == 0 && !(continued && i == 0)) {
                y += block.row().gap();
            }
            PdfSheetBody.paint(canvas, block, slice.from(), slice.to(), y);
            y += block.row().height(slice.from(), slice.to());
        }
    }

    private static void header(PdfPageCanvas canvas, PrintSheet sheet) {
        double middle = PrintMetrics.HEADER_TOP + PrintMetrics.HEADER_HEIGHT / 2;
        canvas.logo(LEFT, middle - PrintMetrics.LOGO_SIZE / 2, PrintMetrics.LOGO_SIZE);
        double textLeft = LEFT + PrintMetrics.LOGO_SIZE + 3 * MM;
        double textTop = middle - (18.85 + 11.31) / 2;
        canvas.text("VR-RIS PACS", BRAND, textLeft, textTop, 18.85);
        canvas.text("Hệ thống thông tin chẩn đoán hình ảnh", BRAND_NOTE, textLeft, textTop + 18.85, 11.31);

        double codeLeft = code(canvas, "Mã bệnh nhân: ", sheet.patientCode(), RIGHT);
        code(canvas, "Mã hồ sơ: ", sheet.accessionNumber(), codeLeft - 6 * MM);
        canvas.horizontal(LEFT, RIGHT, PrintMetrics.HEADER_RULE_TOP + RULE / 2, RULE);
    }

    /** Vẽ một mã vạch kèm chữ, mép phải tại right; trả về mép trái. */
    private static double code(PdfPageCanvas canvas, String label, String code, double right) {
        double barWidth = PdfPageCanvas.barcodeWidth(code, PrintMetrics.BARCODE_MAX_WIDTH);
        double width = Math.max(barWidth, canvas.widthOf(label + code, CODE));
        double center = right - width / 2;
        canvas.barcode(code, center - barWidth / 2, PrintMetrics.HEADER_TOP, barWidth, PrintMetrics.BARCODE_HEIGHT);
        canvas.centered(label + code, CODE, center, PrintMetrics.HEADER_TOP + PrintMetrics.BARCODE_HEIGHT + 0.6 * MM, 9.86);
        return right - width;
    }

    private static void title(PdfPageCanvas canvas, PrintSheet sheet) {
        double center = LEFT + WIDTH / 2;
        canvas.centered(sheet.title(), TITLE, center, PrintMetrics.TITLE_TOP, 20.4);
        canvas.centered("Mẫu " + sheet.formCode() + " · PHIẾU KẾT QUẢ", FORM, center,
                PrintMetrics.TITLE_TOP + 20.4 + MM, 11.6);
    }

    /** Khối in và ký: trái là mã QR đối chiếu và thông tin lần in, phải là chỗ ký. */
    private static void signature(PdfPageCanvas canvas, PrintSheet sheet, Map<Face, BaseFont> fonts) {
        double top = PrintMetrics.SIGN_TOP + 3 * MM;
        canvas.horizontal(LEFT, RIGHT, PrintMetrics.SIGN_TOP, PdfPageCanvas.HAIRLINE);
        canvas.qr(sheet.qrContent(), LEFT, top, PrintMetrics.QR_SIZE);

        double leftWidth = (WIDTH - 10 * MM) * 1.15 / 2.15;
        double textLeft = LEFT + PrintMetrics.QR_SIZE + 3.5 * MM;
        double textWidth = LEFT + leftWidth - textLeft;
        double y = top;
        for (String item : List.of("In bởi: " + sheet.printedBy(), "In lúc: " + sheet.printedAt(),
                "Mã đối chiếu: " + sheet.accessionNumber())) {
            y = lines(canvas, PdfPageCanvas.wrap(fonts, item, PRINTED, textWidth), PRINTED, textLeft, y, 11.7);
        }
        lines(canvas, PdfPageCanvas.wrap(fonts, "Quét mã QR để đối chiếu phiếu với hồ sơ trên hệ thống.",
                PRINTED_NOTE, textWidth), PRINTED_NOTE, textLeft, y + 1.2 * MM, 10.8);

        double signLeft = LEFT + leftWidth + 10 * MM;
        double center = (signLeft + RIGHT) / 2;
        PrintSheet.Signature signature = sheet.signature();
        canvas.centered(signature.date(), SIGN_DATE, center, top, 12.18);
        canvas.centered(signature.role(), SIGN_ROLE, center, top + 12.18 + MM, 12.76);
        canvas.centered("(Ký, ghi rõ họ tên)", SIGN_NOTE, center, top + 12.18 + MM + 12.76, 11.02);
        List<String> name = PdfPageCanvas.wrap(fonts, signature.name(), SIGN_NAME, RIGHT - signLeft);
        double nameTop = PrintMetrics.SIGN_TOP + PrintMetrics.SIGN_HEIGHT - name.size() * 12.76;
        for (int i = 0; i < name.size(); i++) {
            canvas.centered(name.get(i), SIGN_NAME, center, nameTop + i * 12.76, 12.76);
        }
    }

    private static double lines(PdfPageCanvas canvas, List<String> lines, Style style, double x, double top,
                                double lineHeight) {
        double y = top;
        for (String line : lines) {
            canvas.text(line, style, x, y, lineHeight);
            y += lineHeight;
        }
        return y;
    }

    private static void footer(PdfPageCanvas canvas, int page, int total) {
        canvas.horizontal(LEFT, RIGHT, PrintMetrics.FOOTER_TOP + RULE / 2, RULE);
        canvas.text("Dữ liệu giả phục vụ đồ án, không dùng cho mục đích lâm sàng.", FOOTER, LEFT,
                PrintMetrics.FOOTER_TEXT_TOP, 10.64);
        String number = "Trang " + page + "/" + total;
        canvas.text(number, PAGE_NUMBER, RIGHT - canvas.widthOf(number, PAGE_NUMBER), PrintMetrics.FOOTER_TEXT_TOP, 10.64);
    }
}
