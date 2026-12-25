package com.vrris.pacs.service.impl;

import com.lowagie.text.pdf.BaseFont;
import com.vrris.pacs.exception.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.util.EnumMap;
import java.util.Map;

/**
 * Nạp bộ font của phiếu in: Open Sans (thường, đậm, nghiêng) đóng gói sẵn trong jar, cùng file với Frontend
 * (Frontend/src/features/printing/assets/fonts), nên hai đường in ra cùng một kiểu chữ trên mọi máy.
 *
 * Các font có sẵn trong PDF (Helvetica...) dùng bảng mã WinAnsi, KHÔNG có dấu tiếng Việt. Thiếu font thì trả 503,
 * TUYỆT ĐỐI không âm thầm dùng font khác: phiếu kết quả mất dấu là sai nội dung y tế.
 */
@Component
class PdfPrintFonts {

    /** Kiểu chữ; SYMBOLS là font phụ cho mũi tên, ô đánh dấu... mà Open Sans không có. */
    enum Face {
        REGULAR("OpenSans-Regular.ttf"),
        BOLD("OpenSans-Bold.ttf"),
        ITALIC("OpenSans-Italic.ttf"),
        SYMBOLS("PrintSymbols.ttf");

        private final String fileName;

        Face(String fileName) {
            this.fileName = fileName;
        }
    }

    private static final Logger log = LoggerFactory.getLogger(PdfPrintFonts.class);

    private final String location;

    /** Khởi tạo với thư mục chứa font; mặc định là bộ font đóng gói trong jar. */
    PdfPrintFonts(@Value("${app.print.font-location:classpath:/fonts/print/}") String location) {
        this.location = location.endsWith("/") ? location : location + "/";
    }

    /** Nạp đủ bốn font; thiếu bất kỳ font nào thì 503 PRINT_FONT_MISSING. */
    Map<Face, BaseFont> load() {
        Map<Face, BaseFont> fonts = new EnumMap<>(Face.class);
        for (Face face : Face.values()) {
            fonts.put(face, load(face));
        }
        return fonts;
    }

    private BaseFont load(Face face) {
        Resource resource = new DefaultResourceLoader().getResource(location + face.fileName);
        try (InputStream in = resource.getInputStream()) {
            // Không dùng bộ nhớ đệm font tĩnh của OpenPDF: BaseFont giữ trạng thái theo từng file PDF.
            return BaseFont.createFont(face.fileName, BaseFont.IDENTITY_H, BaseFont.EMBEDDED, false, in.readAllBytes(), null);
        } catch (IOException | RuntimeException e) {
            log.error("Khong nap duoc font phieu in {}: {}", location + face.fileName, e.getMessage());
            throw new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "PRINT_FONT_MISSING",
                    "May chu khong nap duoc font " + face.fileName + " de dung phieu PDF tieng Viet. "
                            + "Kiem tra app.print.font-location hoac thu muc fonts/print trong ban dong goi.");
        }
    }
}
