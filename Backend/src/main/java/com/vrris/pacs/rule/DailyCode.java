package com.vrris.pacs.rule;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Objects;

/**
 * Các mã do hệ thống cấp theo thứ tự trong ngày: tiền tố + ngày + số thứ tự có đệm số 0.
 *
 * Lớp này chỉ ghép chuỗi; việc cấp số thứ tự nguyên tử thuộc về tầng service (qua {@code DailySequenceDao}).
 * Mỗi loại mã có bộ đếm riêng, nếu không mã LSVV sẽ nhảy số theo số bệnh nhân trong ngày.
 *
 * Định dạng của ORDER_CODE, VISIT_CODE và PATIENT_CODE CHƯA được nhóm chốt (`doc/02-erd.md` mục 9); đổi thì
 * chỉ sửa ở đây.
 */
public enum DailyCode {

    /** Khóa nối RIS với DICOM, sinh ngay khi tạo ca kể cả khi chưa có ảnh (ví dụ "2026103100001"). */
    ACCESSION_NUMBER("ACC", "", "yyyyMMdd", 5),
    /** Mã phiếu chỉ định (ví dụ "PH20261031001"). */
    ORDER_CODE("ORD", "PH", "yyyyMMdd", 3),
    /** Mã lần khám / LSVV (ví dụ "VV261205001"); hệ thống cấp vì gõ tay dễ trùng hoặc lệch khuôn. */
    VISIT_CODE("VIS", "VV", "yyMMdd", 3),
    /** Mã bệnh nhân tiếp nhận mới (ví dụ "BN261205001"); hệ thống cấp vì gõ tay chậm và dễ trùng. */
    PATIENT_CODE("PAT", "BN", "yyMMdd", 3);

    private final String counter;
    private final String prefix;
    private final DateTimeFormatter dateFormat;
    private final int digits;

    DailyCode(String counter, String prefix, String datePattern, int digits) {
        this.counter = counter;
        this.prefix = prefix;
        this.dateFormat = DateTimeFormatter.ofPattern(datePattern);
        this.digits = digits;
    }

    /** Số thứ tự lớn nhất trong một ngày: 999 với mã 3 chữ số, 99999 với mã 5 chữ số. */
    public int maxPerDay() {
        return (int) Math.pow(10, digits) - 1;
    }

    /** Phần đầu của mã, giống nhau cho mọi mã cùng loại trong ngày. */
    public String datePrefix(LocalDate date) {
        Objects.requireNonNull(date, "date");
        return prefix + date.format(dateFormat);
    }

    /** Khóa dòng trong bảng daily_sequence cho ngày này. */
    public String sequenceKey(LocalDate date) {
        return counter + ":" + datePrefix(date);
    }

    public String format(LocalDate date, int sequenceOfDay) {
        if (sequenceOfDay < 1 || sequenceOfDay > maxPerDay()) {
            throw new IllegalArgumentException(
                    "sequenceOfDay phai trong khoang 1.." + maxPerDay() + ", nhan duoc " + sequenceOfDay);
        }
        return datePrefix(date) + String.format("%0" + digits + "d", sequenceOfDay);
    }
}
