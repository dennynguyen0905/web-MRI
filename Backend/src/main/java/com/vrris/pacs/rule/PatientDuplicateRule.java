package com.vrris.pacs.rule;

import java.text.Normalizer;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;

/**
 * Quy tắc nghi trùng người theo số điện thoại. Thuần Java (luật ArchUnit L5).
 *
 * Số điện thoại KHÔNG định danh một người (cha con, vợ chồng thường dùng chung), nên chia hai mức:
 * <ul>
 *   <li><b>Cảnh báo mềm</b>: chỉ trùng số điện thoại. Backend không chặn; {@code GET /patients?phone=}
 *       trả các hồ sơ đang dùng số đó để màn hình tiếp nhận cảnh báo.</li>
 *   <li><b>Chặn 409</b>: trùng số điện thoại VÀ họ tên VÀ ngày sinh (xem {@link #isSamePerson}) — gần như
 *       chắc chắn là cùng một người, cùng quy tắc với chặn trùng số BHXH.</li>
 * </ul>
 */
public final class PatientDuplicateRule {

    /** Dưới ngần này chữ số thì không coi là số điện thoại để đối chiếu (tránh khớp nhầm số nội bộ ngắn). */
    public static final int MIN_PHONE_DIGITS = 9;

    private PatientDuplicateRule() {
    }

    /**
     * Chuẩn hóa số điện thoại về dạng chỉ gồm chữ số, đầu số 0: bỏ khoảng trắng, dấu chấm, gạch, ngoặc;
     * {@code +84912345678} và {@code 84912345678} đổi thành {@code 0912345678}.
     *
     * @return null nếu rỗng hoặc ít hơn {@link #MIN_PHONE_DIGITS} chữ số
     */
    public static String normalizePhone(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        String digits = trimmed.replaceAll("\\D", "");
        if (digits.isEmpty()) {
            return null;
        }
        boolean international = trimmed.startsWith("+") || (digits.startsWith("84") && digits.length() >= 11);
        if (international && digits.startsWith("84")) {
            digits = "0" + digits.substring(2);
        }
        return digits.length() < MIN_PHONE_DIGITS ? null : digits;
    }

    /**
     * Các dạng chữ số có thể đang lưu trong CSDL cho cùng một số đã chuẩn hóa (đầu {@code 0},
     * {@code +84}, {@code 84}). Dùng để tra cứu mà không phải chuẩn hóa lại dữ liệu cũ.
     */
    public static List<String> phoneVariants(String normalized) {
        if (normalized == null) {
            return List.of();
        }
        if (normalized.startsWith("0")) {
            String rest = normalized.substring(1);
            return List.of(normalized, "+84" + rest, "84" + rest);
        }
        return List.of(normalized);
    }

    /** Hai số điện thoại có cùng một số sau khi chuẩn hóa; số không hợp lệ thì không bao giờ khớp. */
    public static boolean samePhone(String a, String b) {
        String na = normalizePhone(a);
        return na != null && na.equals(normalizePhone(b));
    }

    /**
     * Chuẩn hóa họ tên để so sánh: bỏ dấu tiếng Việt (kể cả đ/Đ), đưa về chữ thường, gộp khoảng trắng.
     * Bỏ dấu CÓ CHỦ ĐÍCH: tiếp nhận hay gõ "Nguyen Van A" cho một hồ sơ đã lưu "Nguyễn Văn A", và đã
     * đòi thêm trùng số điện thoại lẫn ngày sinh thì nguy cơ khớp nhầm hai người khác nhau là rất thấp.
     */
    public static String normalizeName(String name) {
        if (name == null) {
            return "";
        }
        String decomposed = Normalizer.normalize(name, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .replace('đ', 'd')
                .replace('Đ', 'D');
        return decomposed.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    /**
     * Cùng một người khi họ tên (đã chuẩn hóa) giống nhau và ngày sinh giống nhau. Thiếu ngày sinh ở một
     * bên thì KHÔNG đủ căn cứ để chặn (chỉ còn là cảnh báo mềm).
     */
    public static boolean isSamePerson(String nameA, LocalDate dobA, String nameB, LocalDate dobB) {
        String na = normalizeName(nameA);
        if (na.isEmpty() || dobA == null || dobB == null) {
            return false;
        }
        return na.equals(normalizeName(nameB)) && dobA.equals(dobB);
    }
}
