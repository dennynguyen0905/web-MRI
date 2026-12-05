package com.vrris.pacs.rule;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Objects;

/**
 * Sinh order_code cho chỉ định chụp: tiền tố "PH" + YYYYMMDD + 3 chữ số tăng dần trong ngày
 * (ví dụ "PH20261031001").
 *
 * Định dạng này CHƯA được nhóm chốt; nếu đổi thì sửa ở đây và ở ImagingOrderServiceImpl.
 * Lớp này chỉ ghép chuỗi; việc cấp số thứ tự thuộc về tầng service.
 */
public final class OrderCodeGenerator {

    private static final String PREFIX = "PH";
    private static final DateTimeFormatter DATE_PREFIX = DateTimeFormatter.BASIC_ISO_DATE;
    public static final int MAX_SEQUENCE_PER_DAY = 999;

    private OrderCodeGenerator() {
    }

    public static String datePrefix(LocalDate date) {
        Objects.requireNonNull(date, "date");
        return PREFIX + date.format(DATE_PREFIX);
    }

    /** Khóa dòng trong bảng daily_sequence cho ngày này, dùng để cấp số thứ tự nguyên tử. */
    public static String sequenceKey(LocalDate date) {
        return "ORD:" + datePrefix(date);
    }

    public static String format(LocalDate date, int sequenceOfDay) {
        if (sequenceOfDay < 1 || sequenceOfDay > MAX_SEQUENCE_PER_DAY) {
            throw new IllegalArgumentException(
                    "sequenceOfDay phai trong khoang 1.." + MAX_SEQUENCE_PER_DAY + ", nhan duoc " + sequenceOfDay);
        }
        return datePrefix(date) + String.format("%03d", sequenceOfDay);
    }
}
