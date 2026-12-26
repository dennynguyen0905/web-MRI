package com.vrris.pacs.rule;

import com.vrris.pacs.enums.PrintSection;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Thuần Java, không cần Spring hay Docker - chạy được cả khi máy dev chưa có Testcontainers.
 */
class PrintDocumentNamingTest {

    @Test
    void ten_file_gom_ma_benh_nhan_ma_ho_so_phan_in_va_ngay() {
        String name = PrintDocumentNaming.fileName(
                "TEST0001", "2026102900001", PrintSection.FUNCTIONAL, LocalDate.of(2026, 11, 6));

        assertThat(name).isEqualTo("phieu_TEST0001_2026102900001_chan-doan-chuc-nang_20261106.pdf");
    }

    @ParameterizedTest
    @EnumSource(PrintSection.class)
    void moi_phan_in_co_slug_va_tieu_de_rieng(PrintSection section) {
        assertThat(PrintDocumentNaming.slug(section)).isNotBlank();
        assertThat(PrintDocumentNaming.title(section)).isNotBlank();
    }

    @Test
    void hai_phan_in_khac_nhau_cho_ra_hai_ten_file_khac_nhau() {
        LocalDate day = LocalDate.of(2026, 11, 6);
        String a = PrintDocumentNaming.fileName("TEST0001", "2026102900001", PrintSection.LABS, day);
        String b = PrintDocumentNaming.fileName("TEST0001", "2026102900001", PrintSection.DRUGS, day);

        // Mỗi phần là một file riêng - tải cả hai cùng lúc không được đè lên nhau.
        assertThat(a).isNotEqualTo(b);
    }

    @Test
    void ky_tu_khong_an_toan_trong_ten_file_bi_thay_bang_gach_ngang() {
        assertThat(PrintDocumentNaming.sanitize("TEST/0001 A")).isEqualTo("TEST-0001-A");
        assertThat(PrintDocumentNaming.sanitize("  ")).isEqualTo("khong-ro");
        assertThat(PrintDocumentNaming.sanitize(null)).isEqualTo("khong-ro");
    }

    @Test
    void ma_chi_gom_ky_tu_dieu_khien_cung_tra_khong_ro() {
        // Ký tự điều khiển không phải khoảng trắng theo String.isBlank nên qua được cửa kiểm đầu,
        // nhưng trim() xóa sạch -> tên file không được rỗng.
        assertThat(PrintDocumentNaming.sanitize("\u0001")).isEqualTo("khong-ro");
        assertThat(PrintDocumentNaming.fileName("\u0001", "\u0000", PrintSection.OVERVIEW,
                LocalDate.of(2026, 11, 6)))
                .isEqualTo("phieu_khong-ro_khong-ro_tong-quan-kham_20261106.pdf");
    }
}
