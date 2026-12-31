package com.vrris.pacs.rule;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;

import java.time.LocalDate;
import java.util.Arrays;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Định dạng của bốn loại mã cấp theo ngày — chạy thẳng, không cần Spring, không cần Docker. */
class DailyCodeTest {

    @ParameterizedTest
    @CsvSource({
            "ACCESSION_NUMBER, 2026-10-31, 1,     2026103100001",
            "ACCESSION_NUMBER, 2026-10-31, 42,    2026103100042",
            "ACCESSION_NUMBER, 2026-10-31, 99999, 2026103199999",
            "ORDER_CODE,       2026-10-31, 1,     PH20261031001",
            "ORDER_CODE,       2026-10-31, 999,   PH20261031999",
            "VISIT_CODE,       2026-12-05, 1,     VV261205001",
            "VISIT_CODE,       2026-12-05, 999,   VV261205999",
            "PATIENT_CODE,     2026-12-05, 1,     BN261205001",
            "PATIENT_CODE,     2026-12-05, 42,    BN261205042",
            "PATIENT_CODE,     2026-12-05, 999,   BN261205999"
    })
    void format_ghep_dung_tien_to_ngay_va_so_thu_tu(DailyCode code, LocalDate date, int sequence, String expected) {
        assertThat(code.format(date, sequence)).isEqualTo(expected);
    }

    @ParameterizedTest
    @CsvSource({
            "ACCESSION_NUMBER, 20260105,   ACC:20260105",
            "ORDER_CODE,       PH20260105, ORD:PH20260105",
            "VISIT_CODE,       VV260105,   VIS:VV260105",
            "PATIENT_CODE,     BN260105,   PAT:BN260105"
    })
    void datePrefix_va_sequenceKey_dung_khuon_co_dem_so_khong(DailyCode code, String prefix, String key) {
        LocalDate date = LocalDate.of(2026, 1, 5);
        assertThat(code.datePrefix(date)).isEqualTo(prefix);
        assertThat(code.sequenceKey(date)).isEqualTo(key);
    }

    /** Bộ đếm phải tách nhau, nếu không mã LSVV sẽ nhảy số theo số bệnh nhân trong ngày. */
    @Test
    void moi_loai_ma_co_bo_dem_rieng() {
        LocalDate date = LocalDate.of(2026, 12, 5);
        assertThat(Arrays.stream(DailyCode.values()).map(code -> code.sequenceKey(date))).doesNotHaveDuplicates();
    }

    @ParameterizedTest
    @EnumSource(DailyCode.class)
    void format_nem_loi_khi_sequence_ngoai_khoang(DailyCode code) {
        LocalDate date = LocalDate.of(2026, 2, 28);
        assertThatThrownBy(() -> code.format(date, 0))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("1.." + code.maxPerDay());
        assertThatThrownBy(() -> code.format(date, -1)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> code.format(date, code.maxPerDay() + 1)).isInstanceOf(IllegalArgumentException.class);
    }

    @ParameterizedTest
    @EnumSource(DailyCode.class)
    void datePrefix_khong_nhan_null(DailyCode code) {
        assertThatThrownBy(() -> code.datePrefix(null)).isInstanceOf(NullPointerException.class);
    }
}
