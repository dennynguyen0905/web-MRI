package com.vrris.pacs.rule;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class VisitCodeGeneratorTest {

    @Test
    void format_ghep_dung_tien_to_VV_ngay_va_3_chu_so() {
        assertThat(VisitCodeGenerator.format(LocalDate.of(2026, 12, 5), 1))
                .isEqualTo("VV261205001");
        assertThat(VisitCodeGenerator.format(LocalDate.of(2026, 12, 5), 999))
                .isEqualTo("VV261205999");
    }

    @Test
    void datePrefix_dung_khuon_yyMMdd() {
        assertThat(VisitCodeGenerator.datePrefix(LocalDate.of(2026, 1, 9))).isEqualTo("VV260109");
    }

    @Test
    void sequenceKey_rieng_khong_dung_chung_voi_benh_nhan_hay_chi_dinh() {
        LocalDate date = LocalDate.of(2026, 12, 5);
        assertThat(VisitCodeGenerator.sequenceKey(date)).isEqualTo("VIS:VV261205");
        // Ba bo dem phai tach nhau, neu khong ma LSVV se nhay so theo so benh nhan trong ngay.
        assertThat(VisitCodeGenerator.sequenceKey(date))
                .isNotEqualTo(PatientCodeGenerator.sequenceKey(date))
                .isNotEqualTo(OrderCodeGenerator.sequenceKey(date));
    }

    @Test
    void format_nem_loi_khi_sequence_ngoai_khoang() {
        assertThatThrownBy(() -> VisitCodeGenerator.format(LocalDate.now(), 0))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> VisitCodeGenerator.format(LocalDate.now(), 1000))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void datePrefix_khong_nhan_null() {
        assertThatThrownBy(() -> VisitCodeGenerator.datePrefix(null))
                .isInstanceOf(NullPointerException.class);
    }
}
