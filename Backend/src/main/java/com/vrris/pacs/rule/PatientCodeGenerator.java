package com.vrris.pacs.rule;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Objects;

/**
 * Sinh patient_code cho bệnh nhân mới: tiền tố "BN" + YYMMDD + 3 chữ số tăng dần trong ngày
 * (ví dụ "BN261205001" = bệnh nhân thứ nhất tiếp nhận ngày 05/12/2026).
 *
 * Lý do có lớp này: tiếp nhận trước đây bắt KTV/bác sĩ tự gõ mã bệnh nhân — việc này vốn do hệ thống
 * cấp theo thứ tự trong ngày, gõ tay thì vừa chậm vừa dễ trùng (409 PATIENT_DUPLICATE_CODE).
 *
 * Cùng khuôn với {@link OrderCodeGenerator}: lớp này chỉ ghép chuỗi, việc cấp số thứ tự nguyên tử
 * thuộc về tầng service (qua {@code DailySequenceDao}).
 *
 * Định dạng CHƯA được nhóm chốt (`doc/02-erd.md` mục 9); đổi thì sửa ở đây và ở PatientServiceImpl.
 */
public final class PatientCodeGenerator {

    private static final String PREFIX = "BN";
    private static final DateTimeFormatter DATE_PREFIX = DateTimeFormatter.ofPattern("yyMMdd");
    public static final int MAX_SEQUENCE_PER_DAY = 999;

    private PatientCodeGenerator() {
    }

    public static String datePrefix(LocalDate date) {
        Objects.requireNonNull(date, "date");
        return PREFIX + date.format(DATE_PREFIX);
    }

    /** Khóa dòng trong bảng daily_sequence cho ngày này, dùng để cấp số thứ tự nguyên tử. */
    public static String sequenceKey(LocalDate date) {
        return "PAT:" + datePrefix(date);
    }

    public static String format(LocalDate date, int sequenceOfDay) {
        if (sequenceOfDay < 1 || sequenceOfDay > MAX_SEQUENCE_PER_DAY) {
            throw new IllegalArgumentException(
                    "sequenceOfDay phai trong khoang 1.." + MAX_SEQUENCE_PER_DAY + ", nhan duoc " + sequenceOfDay);
        }
        return datePrefix(date) + String.format("%03d", sequenceOfDay);
    }
}
