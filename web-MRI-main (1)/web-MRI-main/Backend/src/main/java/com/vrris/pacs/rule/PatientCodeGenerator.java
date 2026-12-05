package com.vrris.pacs.rule;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Objects;

/**
 * Sinh patient_code cho benh nhan tao moi tren RIS (2026-12-05): nguoi dung KHONG nhap tay ma
 * nua - ma tang dan theo thu tu benh nhan duoc tiep nhan trong ngay.
 *
 * Dinh dang: "BN" + YYYYMMDD + 4 chu so (vi du "BN202612050001"), cung kieu quy uoc voi
 * rule.OrderCodeGenerator ("PH" + YYYYMMDD + 3 chu so). ❓ Chua co nguoi xac nhan rieng cho dinh
 * dang nay - neu nhom chot khac thi chi sua o day.
 *
 * Thuan Java, khong dung DB (ArchUnit L5) - so tiep theo trong ngay do service cap qua
 * dao.DailySequenceDao (bang daily_sequence V9, khoa "PAT:BN<YYYYMMDD>").
 */
public final class PatientCodeGenerator {

    private static final String PREFIX = "BN";
    private static final DateTimeFormatter DATE_PREFIX = DateTimeFormatter.BASIC_ISO_DATE;
    public static final int MAX_SEQUENCE_PER_DAY = 9_999;

    private PatientCodeGenerator() {
    }

    public static String datePrefix(LocalDate date) {
        Objects.requireNonNull(date, "date");
        return PREFIX + date.format(DATE_PREFIX);
    }

    /** Khoa trong bang daily_sequence cho ngay nay. */
    public static String sequenceKey(LocalDate date) {
        return "PAT:" + datePrefix(date);
    }

    public static String format(LocalDate date, int sequenceOfDay) {
        if (sequenceOfDay < 1 || sequenceOfDay > MAX_SEQUENCE_PER_DAY) {
            throw new IllegalArgumentException(
                    "sequenceOfDay phai trong khoang 1.." + MAX_SEQUENCE_PER_DAY + ", nhan duoc " + sequenceOfDay);
        }
        return datePrefix(date) + String.format("%04d", sequenceOfDay);
    }
}
