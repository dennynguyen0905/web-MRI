package com.vrris.pacs.rule;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Chuẩn hóa và ngắt dòng chữ cho phiếu in.
 *
 * Bản chép đôi của Frontend/src/features/printing/lib/text.ts: hai đường in (trình duyệt và PDF máy chủ) phải
 * ngắt dòng giống nhau. Sửa một bên thì sửa cả bên kia; doc/mau-in/doi-chieu-hai-duong-in.json khóa hai bên.
 */
public final class PrintText {

    /** Ký hiệu in ra khi ô không có giá trị. */
    public static final String MISSING = "—";

    private static final double EPSILON = 1e-6;

    /** Bề rộng của một ký tự theo font và cỡ chữ đang dùng, tính bằng pt. */
    @FunctionalInterface
    public interface CharWidth {
        double of(int codePoint);
    }

    private PrintText() {
    }

    /**
     * Đưa chữ nhập tay về dạng in được mà không làm mất nội dung: dấu tiếng Việt tổ hợp về dạng dựng sẵn,
     * mọi kiểu xuống dòng về một kiểu, bỏ các ký tự vô hình (vốn không có hình để in).
     */
    public static String clean(String raw) {
        if (raw == null) {
            return "";
        }
        return Normalizer.normalize(raw, Normalizer.Form.NFC)
                .replaceAll("\\r\\n|[\\r\\u000B\\u000C\\u0085\\u2028\\u2029]", "\n")
                .replace("\t", "    ")
                .replaceAll("[\\u00A0\\u2007\\u202F]", " ")
                .replace('\u2011', '-')
                .replaceAll("[\\u0000-\\u0009\\u000E-\\u001F\\u007F-\\u009F\\u00AD\\u200B-\\u200F\\u202A-\\u202E"
                        + "\\u2060-\\u2069\\uFEFF]", "")
                .replaceAll("^[ \\n]+|[ \\n]+$", "");
    }

    /** Giá trị đã chuẩn hóa; không có gì để in thì trả dấu gạch ngang. */
    public static String orDash(String raw) {
        String text = clean(raw);
        return text.isEmpty() ? MISSING : text;
    }

    /** Bỏ dấu, hoa thường và mọi ký tự ngăn cách: "Huyết áp" và "huyet_ap" cùng ra "huyetap". */
    public static String fold(String raw) {
        return Normalizer.normalize(raw == null ? "" : raw, Normalizer.Form.NFD)
                .replaceAll("[\\u0300-\\u036F]", "")
                .replace('đ', 'd')
                .replace('Đ', 'D')
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]", "");
    }

    /** Ngắt chữ thành các dòng vừa bề rộng cho trước; giữ nguyên chỗ xuống dòng, từ quá dài thì cắt theo ký tự. */
    public static List<String> wrap(String text, double maxWidth, CharWidth width) {
        List<String> lines = new ArrayList<>();
        for (String paragraph : text.split("\n", -1)) {
            wrapParagraph(paragraph, maxWidth + EPSILON, width, lines);
        }
        return lines;
    }

    /** Tổng bề rộng của một chuỗi, không tính co chữ (kerning). */
    public static double widthOf(String text, CharWidth width) {
        return text.codePoints().mapToDouble(width::of).sum();
    }

    private static void wrapParagraph(String paragraph, double max, CharWidth width, List<String> out) {
        StringBuilder line = new StringBuilder();
        double used = 0;
        int start = 0;
        while (start < paragraph.length()) {
            boolean spaces = paragraph.charAt(start) == ' ';
            int end = start;
            while (end < paragraph.length() && (paragraph.charAt(end) == ' ') == spaces) {
                end++;
            }
            String token = paragraph.substring(start, end);
            start = end;
            double tokenWidth = widthOf(token, width);
            if (!spaces && used + tokenWidth > max) {
                String done = withoutTrailingSpaces(line);
                if (!done.isEmpty()) {
                    out.add(done);
                }
                line.setLength(0);
                used = 0;
            }
            if (spaces || tokenWidth <= max) {
                line.append(token);
                used += tokenWidth;
                continue;
            }
            for (int codePoint : token.codePoints().toArray()) {
                double charWidth = width.of(codePoint);
                if (used + charWidth > max && !line.isEmpty()) {
                    out.add(line.toString());
                    line.setLength(0);
                    used = 0;
                }
                line.appendCodePoint(codePoint);
                used += charWidth;
            }
        }
        out.add(withoutTrailingSpaces(line));
    }

    private static String withoutTrailingSpaces(CharSequence line) {
        int end = line.length();
        while (end > 0 && line.charAt(end - 1) == ' ') {
            end--;
        }
        return line.subSequence(0, end).toString();
    }
}
