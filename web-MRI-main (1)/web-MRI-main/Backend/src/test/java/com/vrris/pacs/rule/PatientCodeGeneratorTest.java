package com.vrris.pacs.rule;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PatientCodeGeneratorTest {

    @Test
    void format_ghep_dung_tien_to_BN_ngay_va_4_chu_so() {
        assertThat(PatientCodeGenerator.format(LocalDate.of(2026, 12, 5), 1))
                .isEqualTo("BN202612050001");
        assertThat(PatientCodeGenerator.format(LocalDate.of(2026, 12, 5), 9999))
                .isEqualTo("BN202612059999");
    }

    @Test
    void sequenceKey_rieng_theo_ngay_va_khong_trung_khoa_ACC_ORD() {
        assertThat(PatientCodeGenerator.sequenceKey(LocalDate.of(2026, 12, 5)))
                .isEqualTo("PAT:BN20261205");
    }

    @Test
    void format_nem_loi_khi_sequence_ngoai_khoang() {
        assertThatThrownBy(() -> PatientCodeGenerator.format(LocalDate.now(), 0))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> PatientCodeGenerator.format(LocalDate.now(), 10_000))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
