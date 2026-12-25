package com.vrris.pacs.service.impl;

import com.vrris.pacs.service.impl.PdfPageCanvas.Style;
import com.vrris.pacs.service.impl.PdfPrintFonts.Face;

/**
 * Kích thước của phiếu in, tính bằng pt; vị trí đo từ mép trên trang.
 *
 * Bản chép đôi của Frontend/src/features/printing/lib/metrics.ts: sửa một số ở đây thì sửa cả bên kia, nếu không
 * hai đường in lệch nhau. Mẫu đã duyệt: doc/mau-in/Mau-phieu-in-thiet-ke-lai.pdf.
 */
final class PrintMetrics {

    static final double MM = 72 / 25.4;

    static final double PAGE_WIDTH = 210 * MM;
    static final double PAGE_HEIGHT = 297 * MM;
    static final double LEFT = 15 * MM;
    static final double WIDTH = 180 * MM;
    static final double RIGHT = LEFT + WIDTH;

    /** Đường kẻ đậm dưới đầu trang và trên chân trang. */
    static final double RULE = 1.6;

    static final double HEADER_TOP = 11 * MM;
    static final double HEADER_HEIGHT = 13.1 * MM;
    static final double HEADER_RULE_TOP = 27.1 * MM;
    static final double LOGO_SIZE = 9 * MM;
    static final double BARCODE_HEIGHT = 9 * MM;
    static final double BARCODE_MAX_WIDTH = 42 * MM;

    static final double TITLE_TOP = 31.5 * MM;
    /** Nội dung của trang thứ hai trở đi bắt đầu ngay dưới đầu trang. */
    static final double NEXT_BODY_TOP = 31.5 * MM;

    static final double BODY_BOTTOM = 273.5 * MM;
    static final double SIGN_TOP = 238.5 * MM;
    static final double SIGN_HEIGHT = 35 * MM;
    /** Phần nội dung phải chừa ở trang cuối: khối ký cùng 2 mm khoảng thở phía trên. */
    static final double SIGN_RESERVE = SIGN_HEIGHT + 2 * MM;
    static final double QR_SIZE = 22 * MM;

    static final double FOOTER_TOP = 277 * MM;
    static final double FOOTER_TEXT_TOP = 282 * MM;

    /** Chiều cao dòng chữ thường và chữ nhỏ trong các ô. */
    static final double LINE = 13.92;
    static final double HEADING_LINE = 14.5;

    static final Style TEXT = new Style(Face.REGULAR, 9.6);
    static final Style TEXT_BOLD = new Style(Face.BOLD, 9.6);
    static final Style NAME = new Style(Face.BOLD, 10.4);
    static final Style PATIENT_LABEL = new Style(Face.REGULAR, 9);
    static final Style FIELD_LABEL = new Style(Face.BOLD, 9.2);
    static final Style HEADING = new Style(Face.BOLD, 10, 0.02);
    static final Style VITAL_LABEL = new Style(Face.BOLD, 7.6);
    static final Style VITAL_VALUE = new Style(Face.BOLD, 10);

    private PrintMetrics() {
    }
}
