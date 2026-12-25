package com.vrris.pacs.service.impl;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.WriterException;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;
import com.lowagie.text.pdf.Barcode;
import com.lowagie.text.pdf.Barcode128;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.PdfContentByte;
import com.vrris.pacs.rule.PrintText;
import com.vrris.pacs.service.impl.PdfPrintFonts.Face;

import java.util.List;
import java.util.Map;

/**
 * Các nét vẽ cơ bản của phiếu in trên một trang PDF: chữ, đường kẻ, mã vạch, mã QR.
 *
 * Tọa độ tính bằng pt từ góc TRÊN bên trái như CSS (PDF gốc tính từ dưới lên), để đối chiếu thẳng được với bản
 * HTML của trình duyệt. Chỉ vẽ màu đen.
 */
final class PdfPageCanvas {

    /** Độ dày đường kẻ bảng. */
    static final double HAIRLINE = 0.7;

    /** Bề rộng tối đa của một vạch mã vạch: 0,25 mm. */
    private static final double BAR_MODULE = 0.25 * PrintMetrics.MM;

    /** Phần trên và dưới đường chân chữ của Open Sans, theo cỡ chữ; trình duyệt đặt dòng chữ theo hai số này. */
    private static final double ASCENT = 2189d / 2048;
    private static final double DESCENT = 600d / 2048;

    private static final int REPLACEMENT = 0xFFFD;

    /** Kiểu chữ, cỡ chữ và giãn chữ (theo cỡ chữ). */
    record Style(Face face, double size, double spacing) {
        Style(Face face, double size) {
            this(face, size, 0);
        }
    }

    private final PdfContentByte content;
    private final Map<Face, BaseFont> fonts;

    PdfPageCanvas(PdfContentByte content, Map<Face, BaseFont> fonts) {
        this.content = content;
        this.fonts = fonts;
    }

    /** Ngắt chữ theo bề rộng thật của font. */
    static List<String> wrap(Map<Face, BaseFont> fonts, String text, Style style, double maxWidth) {
        return PrintText.wrap(text, maxWidth, codePoint -> charWidth(fonts, codePoint, style));
    }

    double widthOf(String text, Style style) {
        return PrintText.widthOf(text, codePoint -> charWidth(fonts, codePoint, style));
    }

    /** Vẽ một dòng chữ từ mép trái x, trong ô dòng cao lineHeight có mép trên là top. */
    void text(String text, Style style, double x, double top, double lineHeight) {
        double size = style.size();
        double baseline = top + (lineHeight - (ASCENT + DESCENT) * size) / 2 + ASCENT * size;
        content.beginText();
        content.setCharacterSpacing((float) (style.spacing() * size));
        content.setTextMatrix((float) x, fromTop(baseline));
        int start = 0;
        int[] codePoints = text.codePoints().map(c -> faceOf(fonts, c, style.face()) == null ? REPLACEMENT : c).toArray();
        while (start < codePoints.length) {
            Face face = faceOf(fonts, codePoints[start], style.face());
            int end = start + 1;
            while (end < codePoints.length && faceOf(fonts, codePoints[end], style.face()) == face) {
                end++;
            }
            content.setFontAndSize(fonts.get(face), (float) size);
            content.showText(new String(codePoints, start, end - start));
            start = end;
        }
        content.setCharacterSpacing(0);
        content.endText();
    }

    /** Vẽ một dòng chữ căn giữa quanh centerX. */
    void centered(String text, Style style, double centerX, double top, double lineHeight) {
        text(text, style, centerX - widthOf(text, style) / 2, top, lineHeight);
    }

    /** Đường kẻ ngang, y là tâm nét. */
    void horizontal(double x1, double x2, double y, double thickness) {
        line(x1, y, x2, y, thickness);
    }

    /** Đường kẻ dọc, x là tâm nét. */
    void vertical(double x, double y1, double y2, double thickness) {
        line(x, y1, x, y2, thickness);
    }

    /** Logo: ô vuông đen có chữ thập trắng ở giữa, tỷ lệ theo ô 34 đơn vị của mẫu. */
    void logo(double x, double top, double size) {
        double unit = size / 34;
        int[][] cross = {{14, 7}, {20, 7}, {20, 14}, {27, 14}, {27, 20}, {20, 20}, {20, 27}, {14, 27}, {14, 20},
            {7, 20}, {7, 14}, {14, 14}};
        content.rectangle((float) x, fromTop(top + size), (float) size, (float) size);
        content.moveTo((float) (x + cross[0][0] * unit), fromTop(top + cross[0][1] * unit));
        for (int i = 1; i < cross.length; i++) {
            content.lineTo((float) (x + cross[i][0] * unit), fromTop(top + cross[i][1] * unit));
        }
        content.closePath();
        content.eoFill();
    }

    /** Bề rộng mã vạch Code 128 khi vẽ, không quá maxWidth; 0 nếu mã có ký tự không mã hóa được. */
    static double barcodeWidth(String code, double maxWidth) {
        return isEncodable(code) ? Math.min(maxWidth, modules(code) * BAR_MODULE) : 0;
    }

    /** Vẽ mã vạch Code 128 với bề rộng lấy từ barcodeWidth. */
    void barcode(String code, double x, double top, double width, double height) {
        if (width <= 0) {
            return;
        }
        Barcode128 barcode = newBarcode(code);
        barcode.setX((float) (width / modules(code)));
        barcode.setBarHeight((float) height);
        content.saveState();
        content.concatCTM(1, 0, 0, 1, (float) x, fromTop(top + height));
        barcode.placeBarcode(content, null, null);
        content.restoreState();
    }

    /** Vẽ mã QR vuông cạnh size, mức sửa lỗi M. */
    void qr(String text, double x, double top, double size) {
        BitMatrix matrix;
        try {
            matrix = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0, qrHints(text));
        } catch (WriterException e) {
            throw new IllegalStateException("Khong dung duoc ma QR cua phieu in", e);
        }
        double module = size / matrix.getWidth();
        for (int row = 0; row < matrix.getHeight(); row++) {
            int column = 0;
            while (column < matrix.getWidth()) {
                int end = column;
                while (end < matrix.getWidth() && matrix.get(end, row)) {
                    end++;
                }
                if (end > column) {
                    content.rectangle((float) (x + column * module), fromTop(top + (row + 1) * module),
                            (float) ((end - column) * module), (float) module);
                }
                column = end + 1;
            }
        }
        content.fill();
    }

    private static Map<EncodeHintType, Object> qrHints(String text) {
        boolean ascii = text.chars().allMatch(c -> c < 128);
        return ascii
                ? Map.of(EncodeHintType.MARGIN, 0, EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.M)
                : Map.of(EncodeHintType.MARGIN, 0, EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.M,
                        EncodeHintType.CHARACTER_SET, "UTF-8");
    }

    private static boolean isEncodable(String code) {
        return !code.isEmpty() && code.chars().allMatch(c -> c >= 32 && c < 127);
    }

    private static Barcode128 newBarcode(String code) {
        Barcode128 barcode = new Barcode128();
        barcode.setCodeType(Barcode.CODE128);
        barcode.setCode(code);
        barcode.setFont(null);
        barcode.setX(1);
        return barcode;
    }

    private static double modules(String code) {
        return newBarcode(code).getBarcodeSize().getWidth();
    }

    private void line(double x1, double y1, double x2, double y2, double thickness) {
        content.setLineWidth((float) thickness);
        content.moveTo((float) x1, fromTop(y1));
        content.lineTo((float) x2, fromTop(y2));
        content.stroke();
    }

    private static float fromTop(double y) {
        return (float) (PrintMetrics.PAGE_HEIGHT - y);
    }

    /** Font có ký tự này: kiểu chữ yêu cầu, rồi tới font ký hiệu; không font nào có thì null. */
    private static Face faceOf(Map<Face, BaseFont> fonts, int codePoint, Face wanted) {
        if (fonts.get(wanted).charExists(codePoint)) {
            return wanted;
        }
        return fonts.get(Face.SYMBOLS).charExists(codePoint) ? Face.SYMBOLS : null;
    }

    private static double charWidth(Map<Face, BaseFont> fonts, int codePoint, Style style) {
        Face face = faceOf(fonts, codePoint, style.face());
        int shown = face == null ? REPLACEMENT : codePoint;
        return fonts.get(face == null ? style.face() : face).getWidth(shown) * style.size() / 1000
                + style.spacing() * style.size();
    }
}
