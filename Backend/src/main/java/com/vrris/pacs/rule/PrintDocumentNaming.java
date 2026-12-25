package com.vrris.pacs.rule;

import com.vrris.pacs.enums.PrintSection;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;

/**
 * Đặt tên file PDF, tiêu đề và mã mẫu của phiếu in.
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

    /** Tiêu đề in ở đầu tờ phiếu. */
    public static String title(PrintSection section) {
        return switch (section) {
            case OVERVIEW -> "KẾT QUẢ TỔNG QUAN KHÁM";
            case LABS -> "KẾT QUẢ XÉT NGHIỆM";
            case FUNCTIONAL -> "KẾT QUẢ CHẨN ĐOÁN HÌNH ẢNH";
            case DRUGS -> "ĐƠN THUỐC / VẬT TƯ TRONG PHIẾU KHÁM";
            case SURGERY -> "PHẪU THUẬT / THỦ THUẬT";
        };
    }

    /** Mã mẫu phiếu, in dưới tiêu đề và nằm trong mã QR đối chiếu. */
    public static String formCode(PrintSection section) {
        return switch (section) {
            case OVERVIEW -> "PK-01";
            case LABS -> "PK-02";
            case FUNCTIONAL -> "PK-03";
            case DRUGS -> "PK-04";
            case SURGERY -> "PK-05";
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
