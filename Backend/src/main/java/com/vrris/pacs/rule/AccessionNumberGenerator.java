package com.vrris.pacs.rule;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Objects;

/**
 * Sinh accession_number cho ca chụp: YYYYMMDD + 5 chữ số tăng dần trong ngày (ví dụ "2026103100001").
 * Đây là khóa nối RIS với DICOM, sinh ngay khi tạo ca, kể cả khi chưa có ảnh.
 *
 * Lớp này chỉ ghép chuỗi; việc cấp số thứ tự tiếp theo thuộc về tầng service.
 */
public final class AccessionNumberGenerator {

    private static final DateTimeFormatter DATE_PREFIX = DateTimeFormatter.BASIC_ISO_DATE;
    public static final int MAX_SEQUENCE_PER_DAY = 99_999;

    private AccessionNumberGenerator() {
    }

    /** Tiền tố ngày (YYYYMMDD) của accession_number. */
    public static String datePrefix(LocalDate date) {
        Objects.requireNonNull(date, "date");
        return date.format(DATE_PREFIX);
    }

    /** Khóa dòng trong bảng daily_sequence cho ngày này, dùng để cấp số thứ tự nguyên tử. */
    public static String sequenceKey(LocalDate date) {
        return "ACC:" + datePrefix(date);
    }

    public static String format(LocalDate date, int sequenceOfDay) {
        if (sequenceOfDay < 1 || sequenceOfDay > MAX_SEQUENCE_PER_DAY) {
            throw new IllegalArgumentException(
                    "sequenceOfDay phai trong khoang 1.." + MAX_SEQUENCE_PER_DAY + ", nhan duoc " + sequenceOfDay);
        }
        return datePrefix(date) + String.format("%05d", sequenceOfDay);
    }
}
