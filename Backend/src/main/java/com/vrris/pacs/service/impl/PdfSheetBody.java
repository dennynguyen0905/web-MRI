package com.vrris.pacs.service.impl;

import com.lowagie.text.pdf.BaseFont;
import com.vrris.pacs.rule.PrintOverviewFields.Field;
import com.vrris.pacs.rule.PrintPagination;
import com.vrris.pacs.service.impl.PdfPageCanvas.Style;
import com.vrris.pacs.service.impl.PdfPrintFonts.Face;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import static com.vrris.pacs.service.impl.PdfPageCanvas.HAIRLINE;
import static com.vrris.pacs.service.impl.PrintMetrics.FIELD_LABEL;
import static com.vrris.pacs.service.impl.PrintMetrics.HEADING;
import static com.vrris.pacs.service.impl.PrintMetrics.HEADING_LINE;
import static com.vrris.pacs.service.impl.PrintMetrics.LEFT;
import static com.vrris.pacs.service.impl.PrintMetrics.LINE;
import static com.vrris.pacs.service.impl.PrintMetrics.MM;
import static com.vrris.pacs.service.impl.PrintMetrics.NAME;
import static com.vrris.pacs.service.impl.PrintMetrics.PATIENT_LABEL;
import static com.vrris.pacs.service.impl.PrintMetrics.TEXT;
import static com.vrris.pacs.service.impl.PrintMetrics.TEXT_BOLD;
import static com.vrris.pacs.service.impl.PrintMetrics.VITAL_LABEL;
import static com.vrris.pacs.service.impl.PrintMetrics.VITAL_VALUE;
import static com.vrris.pacs.service.impl.PrintMetrics.WIDTH;

/**
 * Đổi nội dung một tờ phiếu thành các hàng đã ngắt dòng, biết chiều cao và biết tự vẽ.
 *
 * Mọi bảng và ô đều là một hàng gồm các ô kẻ đủ viền, nên bảng danh sách, bảng nhãn/giá trị, sinh hiệu và ô kết quả
 * dùng chung một cách vẽ và một cách tách khi sang trang.
 */
final class PdfSheetBody {

    /** Một dòng chữ đã ngắt sẵn. */
    private record Line(String text, Style style) {
    }

    /** Một ô: các dòng chữ, bề rộng, đệm ngang và cách căn. */
    private record Cell(List<Line> lines, double width, double padding, boolean centered) {
    }

    /**
     * Một hàng để chia trang và vẽ.
     *
     * @param boxed false là tiêu đề mục: chỉ có chữ, không viền
     */
    record Block(PrintPagination.Row row, List<Cell> cells, double padTop, boolean boxed) {
    }

    private final Map<Face, BaseFont> fonts;
    private final List<Block> blocks = new ArrayList<>();

    private PdfSheetBody(Map<Face, BaseFont> fonts) {
        this.fonts = fonts;
    }

    /** Tiêu đề và bảng THÔNG TIN BỆNH NHÂN, chỉ có ở trang đầu và không bao giờ tách. */
    static List<Block> patient(PrintSheet sheet, Map<Face, BaseFont> fonts) {
        PdfSheetBody body = new PdfSheetBody(fonts);
        body.heading(PrintSheet.PATIENT_HEADING, 0);
        double left = 34 * MM;
        double right = 36 * MM;
        double value = (WIDTH - left - right) / 2;
        List<Field> fields = sheet.patient();
        for (int i = 0; i + 1 < fields.size(); i += 2) {
            Style style = i == 0 ? NAME : TEXT_BOLD;
            body.patientRow(i == 0 ? NAME.size() * 1.45 : LINE, List.of(
                    body.cell(fields.get(i).label(), PATIENT_LABEL, left, 2.4 * MM, false),
                    body.cell(fields.get(i).value(), style, value, 2.4 * MM, false),
                    body.cell(fields.get(i + 1).label(), PATIENT_LABEL, right, 2.4 * MM, false),
                    body.cell(fields.get(i + 1).value(), TEXT_BOLD, value, 2.4 * MM, false)));
        }
        Field last = fields.get(fields.size() - 1);
        body.patientRow(LINE, List.of(
                body.cell(last.label(), PATIENT_LABEL, left, 2.4 * MM, false),
                body.cell(last.value(), TEXT_BOLD, WIDTH - left, 2.4 * MM, false)));
        return body.blocks;
    }

    /** Các mục nội dung riêng của phần in. */
    static List<Block> sections(PrintSheet sheet, Map<Face, BaseFont> fonts) {
        PdfSheetBody body = new PdfSheetBody(fonts);
        for (PrintSheet.Section section : sheet.sections()) {
            body.heading(section.heading(), body.blocks.isEmpty() ? 3 * MM : 3.5 * MM);
            switch (section) {
                case PrintSheet.Vitals vitals -> body.vitals(vitals);
                case PrintSheet.Fields fields -> fields.rows().forEach(body::fieldRow);
                case PrintSheet.Table table -> body.table(table);
                case PrintSheet.Boxes boxes -> body.boxes(boxes);
                case PrintSheet.Empty empty -> body.box(List.of(
                        body.cell(PrintSheet.NO_DATA, TEXT, WIDTH, 4 * MM, true)), 9 * MM, 0);
            }
        }
        return body.blocks;
    }

    /** Vẽ phần của một hàng gồm các dòng from đến trước to; top là mép trên của hàng. */
    static void paint(PdfPageCanvas canvas, Block block, int from, int to, double top) {
        double height = block.row().height(from, to);
        double x = LEFT;
        for (Cell cell : block.cells()) {
            double lineTop = top + (block.boxed() ? HAIRLINE / 2 : 0) + block.padTop();
            for (int i = from; i < to; i++) {
                double lineHeight = block.row().lines().get(i);
                if (i < cell.lines().size()) {
                    Line line = cell.lines().get(i);
                    if (cell.centered()) {
                        canvas.centered(line.text(), line.style(), x + cell.width() / 2, lineTop, lineHeight);
                    } else {
                        canvas.text(line.text(), line.style(), x + cell.padding(), lineTop, lineHeight);
                    }
                }
                lineTop += lineHeight;
            }
            x += cell.width();
        }
        if (block.boxed()) {
            border(canvas, block.cells(), top, height);
        }
    }

    /** Viền đủ bốn cạnh và các đường dọc giữa ô; nét nằm lọt trong bề rộng nội dung. */
    private static void border(PdfPageCanvas canvas, List<Cell> cells, double top, double height) {
        double half = HAIRLINE / 2;
        double right = LEFT + WIDTH;
        canvas.horizontal(LEFT, right, top, HAIRLINE);
        canvas.horizontal(LEFT, right, top + height, HAIRLINE);
        canvas.vertical(LEFT + half, top, top + height, HAIRLINE);
        canvas.vertical(right - half, top, top + height, HAIRLINE);
        double x = LEFT;
        for (Cell cell : cells.subList(0, cells.size() - 1)) {
            x += cell.width();
            canvas.vertical(x, top, top + height, HAIRLINE);
        }
    }

    private void heading(String text, double gap) {
        title(text, gap, 1.8 * MM);
    }

    private void title(String text, double gap, double below) {
        blocks.add(new Block(
                new PrintPagination.Row(gap, below, 0, List.of(HEADING_LINE), true, -1),
                List.of(new Cell(List.of(new Line(text, HEADING)), WIDTH, 0, false)), 0, false));
    }

    private void patientRow(double lineHeight, List<Cell> cells) {
        row(cells, 1.2 * MM, lineHeight, 0, false, -1);
    }

    private void fieldRow(Field field) {
        double label = 38 * MM;
        row(List.of(cell(field.label(), FIELD_LABEL, label, 2.4 * MM, false),
                cell(field.value(), TEXT, WIDTH - label, 2.4 * MM, false)), 1.5 * MM, LINE, 0, false, -1);
    }

    private void vitals(PrintSheet.Vitals vitals) {
        double width = WIDTH / vitals.cells().size();
        double padding = 1.2 * MM;
        List<List<Line>> labels = vitals.cells().stream()
                .map(f -> lines(f.label(), VITAL_LABEL, width - 2 * padding)).toList();
        int labelLines = labels.stream().mapToInt(List::size).max().orElse(1);
        List<Cell> cells = new ArrayList<>();
        int total = labelLines;
        for (int i = 0; i < labels.size(); i++) {
            List<Line> lines = new ArrayList<>(labels.get(i));
            // Nhãn ngắn hơn thì chèn dòng trống để các giá trị thẳng hàng với nhau.
            lines.addAll(Collections.nCopies(labelLines - lines.size(), new Line("", VITAL_LABEL)));
            lines.addAll(lines(vitals.cells().get(i).value(), VITAL_VALUE, width - 2 * padding));
            total = Math.max(total, lines.size());
            cells.add(new Cell(lines, width, padding, true));
        }
        List<Double> heights = new ArrayList<>(Collections.nCopies(labelLines, 9.5));
        heights.addAll(Collections.nCopies(total - labelLines, 13d));
        add(cells, 1.4 * MM, heights, 0, false, -1);
    }

    private void table(PrintSheet.Table table) {
        double fixed = table.columns().stream().filter(c -> c.widthMm() != null).mapToDouble(c -> c.widthMm() * MM).sum();
        List<Double> widths = table.columns().stream()
                .map(c -> c.widthMm() == null ? WIDTH - fixed : c.widthMm() * MM).toList();
        double padding = 2.6 * MM;
        int header = blocks.size();
        List<Cell> titles = new ArrayList<>();
        for (int i = 0; i < widths.size(); i++) {
            titles.add(cell(table.columns().get(i).title(), FIELD_LABEL, widths.get(i), padding, true));
        }
        row(titles, 2.2 * MM, LINE, 0, true, -1);
        for (List<String> values : table.rows()) {
            List<Cell> cells = new ArrayList<>();
            for (int i = 0; i < widths.size(); i++) {
                cells.add(cell(values.get(i), TEXT, widths.get(i), padding, table.columns().get(i).centered()));
            }
            row(cells, 2.4 * MM, LINE, 0, false, header);
        }
    }

    private void boxes(PrintSheet.Boxes boxes) {
        boolean first = true;
        for (Field box : boxes.boxes()) {
            title(box.label(), first ? 0 : 2.6 * MM, MM);
            box(List.of(cell(box.value(), TEXT, WIDTH, 3 * MM, false)), 1.8 * MM, 9 * MM);
            first = false;
        }
    }

    private void box(List<Cell> cells, double padY, double minHeight) {
        row(cells, padY, LINE, minHeight, false, -1);
    }

    private void row(List<Cell> cells, double padY, double lineHeight, double minHeight, boolean keepWithNext, int header) {
        int count = cells.stream().mapToInt(c -> c.lines().size()).max().orElse(1);
        add(cells, padY, Collections.nCopies(count, lineHeight), minHeight, keepWithNext, header);
    }

    private void add(List<Cell> cells, double padY, List<Double> heights, double minHeight, boolean keepWithNext,
                     int header) {
        blocks.add(new Block(
                new PrintPagination.Row(0, 2 * padY + HAIRLINE, minHeight, List.copyOf(heights), keepWithNext, header),
                List.copyOf(cells), padY, true));
    }

    private Cell cell(String text, Style style, double width, double padding, boolean centered) {
        return new Cell(lines(text, style, width - 2 * padding), width, padding, centered);
    }

    private List<Line> lines(String text, Style style, double maxWidth) {
        return PdfPageCanvas.wrap(fonts, text, style, maxWidth).stream().map(t -> new Line(t, style)).toList();
    }
}
