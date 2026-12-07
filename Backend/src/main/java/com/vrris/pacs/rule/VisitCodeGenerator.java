package com.vrris.pacs.rule;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Objects;

/**
 * Sinh visit_code (mã lần khám / LSVV) cho chỉ định mới: tiền tố "VV" + YYMMDD + 3 chữ số tăng dần
 * trong ngày (ví dụ "VV261205001" = lần khám thứ nhất mở ngày 05/12/2026).
 *
 * Lý do có lớp này: trước đây backend lưu nguyên giá trị client gửi lên, nghĩa là mã LSVV do bác sĩ
 * tự gõ. Gõ tay thì hai người dễ nhập trùng, hoặc nhập lệch khuôn làm tra cứu theo lần khám trượt —
 * cùng loại vấn đề đã gặp với patient_code trước khi có {@link PatientCodeGenerator}.
 *
 * Cùng khuôn với {@link PatientCodeGenerator} và {@link OrderCodeGenerator}: lớp này chỉ ghép chuỗi,
 * việc cấp số thứ tự nguyên tử thuộc về tầng service (qua {@code DailySequenceDao}).
 *
 * Định dạng CHƯA được nhóm chốt (`doc/02-erd.md` mục 9); đổi thì sửa ở đây và ở
 * {@code ImagingOrderServiceImpl}.
 */
public final class VisitCodeGenerator {

    private static final String PREFIX = "VV";
    private static final DateTimeFormatter DATE_PREFIX = DateTimeFormatter.ofPattern("yyMMdd");
    public static final int MAX_SEQUENCE_PER_DAY = 999;

    private VisitCodeGenerator() {
    }

    public static String datePrefix(LocalDate date) {
        Objects.requireNonNull(date, "date");
        return PREFIX + date.format(DATE_PREFIX);
    }

    /** Khóa dòng trong bảng daily_sequence cho ngày này, dùng để cấp số thứ tự nguyên tử. */
    public static String sequenceKey(LocalDate date) {
        return "VIS:" + datePrefix(date);
    }

    public static String format(LocalDate date, int sequenceOfDay) {
        if (sequenceOfDay < 1 || sequenceOfDay > MAX_SEQUENCE_PER_DAY) {
            throw new IllegalArgumentException(
                    "sequenceOfDay phai trong khoang 1.." + MAX_SEQUENCE_PER_DAY + ", nhan duoc " + sequenceOfDay);
        }
        return datePrefix(date) + String.format("%03d", sequenceOfDay);
    }
}
