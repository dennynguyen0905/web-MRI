package com.vrris.pacs.rule;

import com.vrris.pacs.enums.PrintSection;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;

/**
 * Đặt tên file PDF của phiếu in.
 *
 * Mỗi phần in là MỘT file riêng, nên tên file phải mang cả mã bệnh nhân, mã hồ sơ và tên phần in
 * để người dùng không lẫn khi tải nhiều file cùng lúc.
 */
public final class PrintDocumentNaming {

    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("yyyyMMdd");

    private PrintDocumentNaming() {
    }

    public static String slug(PrintSection section) {
        return switch (section) {
            case OVERVIEW -> "tong-quan-kham";
            case LABS -> "xet-nghiem";
            case FUNCTIONAL -> "chan-doan-chuc-nang";
            case DRUGS -> "don-thuoc-vat-tu";
            case SURGERY -> "phau-thuat-thu-thuat";
        };
    }

    public static String title(PrintSection section) {
        return switch (section) {
            case OVERVIEW -> "Ket qua tong quan kham";
            case LABS -> "Ket qua xet nghiem";
            case FUNCTIONAL -> "Ket qua chan doan chuc nang chinh";
            case DRUGS -> "Don thuoc/vat tu trong phieu kham";
            case SURGERY -> "Du lieu phau thuat thu thuat";
        };
    }

    /** Ví dụ: phieu_BN2608436_2026102900001_chan-doan-chuc-nang_20261106.pdf */
    public static String fileName(String patientCode, String accessionNumber, PrintSection section, LocalDate printedOn) {
        return "phieu_%s_%s_%s_%s.pdf".formatted(
                sanitize(patientCode), sanitize(accessionNumber), slug(section), DATE.format(printedOn));
    }

    /** Bỏ mọi ký tự không an toàn cho tên file; chỉ giữ chữ, số, gạch ngang, gạch dưới. */
    static String sanitize(String raw) {
        if (raw == null || raw.isBlank()) {
            return "khong-ro";
        }
        String cleaned = raw.trim().replaceAll("[^A-Za-z0-9._-]", "-");
        return cleaned.isBlank() ? "khong-ro" : cleaned;
    }
}
