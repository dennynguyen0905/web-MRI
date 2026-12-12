package com.vrris.pacs.rule;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Test đơn vị cho {@link PatientCodeGenerator} — chạy thẳng, không cần Spring, không cần Docker.
 *
 * Vì sao có file này: trước 2026-12-12 lớp này là generator DUY NHẤT trong {@code rule/} không có
 * test riêng ({@link OrderCodeGenerator}, {@link AccessionNumberGenerator} và
 * {@link VisitCodeGenerator} đều có), và JaCoCo đo được **0/4 nhánh** — tức hàng rào chặn số thứ
 * tự ngoài khoảng chưa bao giờ được chạy qua. Nó lại đúng là lớp cấp mã bệnh nhân, thứ mà cả
 * nghiệp vụ tiếp nhận dựa vào.
 */
class PatientCodeGeneratorTest {

    @Test
    void format_ghep_dung_tien_to_BN_ngay_va_3_chu_so() {
        assertThat(PatientCodeGenerator.format(LocalDate.of(2026, 12, 5), 1))
                .isEqualTo("BN261205001");
        assertThat(PatientCodeGenerator.format(LocalDate.of(2026, 12, 5), 42))
                .isEqualTo("BN261205042");
        assertThat(PatientCodeGenerator.format(LocalDate.of(2026, 12, 5), 999))
                .isEqualTo("BN261205999");
    }

    @Test
    void datePrefix_dung_khuon_yyMMdd_co_dem_so_khong() {
        assertThat(PatientCodeGenerator.datePrefix(LocalDate.of(2026, 1, 9))).isEqualTo("BN260109");
        assertThat(PatientCodeGenerator.datePrefix(LocalDate.of(2026, 12, 31))).isEqualTo("BN261231");
    }

    @Test
    void sequenceKey_rieng_khong_dung_chung_voi_chi_dinh_hay_lan_kham() {
        LocalDate date = LocalDate.of(2026, 12, 5);
        assertThat(PatientCodeGenerator.sequenceKey(date)).isEqualTo("PAT:BN261205");
        // Ba bộ đếm phải tách nhau, nếu không mã bệnh nhân sẽ nhảy số theo số chỉ định trong ngày.
        assertThat(PatientCodeGenerator.sequenceKey(date))
                .isNotEqualTo(OrderCodeGenerator.sequenceKey(date))
                .isNotEqualTo(VisitCodeGenerator.sequenceKey(date))
                .isNotEqualTo(AccessionNumberGenerator.sequenceKey(date));
    }

    /** Hàng rào này trước giờ chưa test nào chạy qua (JaCoCo: 0/4 nhánh). */
    @Test
    void format_nem_loi_khi_sequence_ngoai_khoang() {
        assertThatThrownBy(() -> PatientCodeGenerator.format(LocalDate.now(), 0))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("1..999");
        assertThatThrownBy(() -> PatientCodeGenerator.format(LocalDate.now(), -1))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> PatientCodeGenerator.format(LocalDate.now(), 1000))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void max_sequence_moi_ngay_la_999() {
        assertThat(PatientCodeGenerator.MAX_SEQUENCE_PER_DAY).isEqualTo(999);
        // Đúng biên trên thì vẫn phải chạy được.
        assertThat(PatientCodeGenerator.format(LocalDate.of(2026, 2, 28),
                PatientCodeGenerator.MAX_SEQUENCE_PER_DAY)).endsWith("999");
    }

    @Test
    void datePrefix_khong_nhan_null() {
        assertThatThrownBy(() -> PatientCodeGenerator.datePrefix(null))
                .isInstanceOf(NullPointerException.class);
    }
}
