package com.vrris.pacs.rule;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

class PatientDuplicateRuleTest {

    @Test
    void normalizePhone_bo_ky_tu_ngan_cach() {
        assertThat(PatientDuplicateRule.normalizePhone("0912 345 678")).isEqualTo("0912345678");
        assertThat(PatientDuplicateRule.normalizePhone("(091) 234-5678")).isEqualTo("0912345678");
        assertThat(PatientDuplicateRule.normalizePhone("0912.345.678")).isEqualTo("0912345678");
    }

    @Test
    void normalizePhone_doi_dau_so_quoc_te_ve_0() {
        assertThat(PatientDuplicateRule.normalizePhone("+84 912 345 678")).isEqualTo("0912345678");
        assertThat(PatientDuplicateRule.normalizePhone("84912345678")).isEqualTo("0912345678");
    }

    @Test
    void normalizePhone_tra_null_khi_rong_hoac_qua_ngan() {
        assertThat(PatientDuplicateRule.normalizePhone(null)).isNull();
        assertThat(PatientDuplicateRule.normalizePhone("   ")).isNull();
        assertThat(PatientDuplicateRule.normalizePhone("abc")).isNull();
        assertThat(PatientDuplicateRule.normalizePhone("12345")).isNull();
    }

    @Test
    void phoneVariants_gom_ba_dang_luu_khi_dau_0() {
        assertThat(PatientDuplicateRule.phoneVariants("0912345678"))
                .containsExactly("0912345678", "+84912345678", "84912345678");
        assertThat(PatientDuplicateRule.phoneVariants(null)).isEmpty();
    }

    @Test
    void samePhone_khop_qua_cac_dinh_dang() {
        assertThat(PatientDuplicateRule.samePhone("0912 345 678", "+84912345678")).isTrue();
        assertThat(PatientDuplicateRule.samePhone("0912345678", "0912345679")).isFalse();
        assertThat(PatientDuplicateRule.samePhone(null, null)).isFalse();
    }

    @Test
    void normalizeName_bo_dau_gop_khoang_trang_va_khong_phan_biet_hoa_thuong() {
        assertThat(PatientDuplicateRule.normalizeName("  Nguyễn   Văn  Đạt ")).isEqualTo("nguyen van dat");
        assertThat(PatientDuplicateRule.normalizeName(null)).isEmpty();
    }

    @Test
    void isSamePerson_can_du_ten_va_ngay_sinh() {
        LocalDate dob = LocalDate.of(1990, 5, 20);
        assertThat(PatientDuplicateRule.isSamePerson("Nguyễn Văn A", dob, "NGUYEN VAN A", dob)).isTrue();
        assertThat(PatientDuplicateRule.isSamePerson("Nguyễn Văn A", dob, "Nguyễn Văn B", dob)).isFalse();
        assertThat(PatientDuplicateRule.isSamePerson("Nguyễn Văn A", dob, "Nguyễn Văn A", dob.plusDays(1))).isFalse();
    }

    @Test
    void isSamePerson_thieu_ngay_sinh_thi_khong_du_can_cu_de_chan() {
        LocalDate dob = LocalDate.of(1990, 5, 20);
        assertThat(PatientDuplicateRule.isSamePerson("Nguyễn Văn A", null, "Nguyễn Văn A", dob)).isFalse();
        assertThat(PatientDuplicateRule.isSamePerson("Nguyễn Văn A", dob, "Nguyễn Văn A", null)).isFalse();
        assertThat(PatientDuplicateRule.isSamePerson("", dob, "", dob)).isFalse();
    }
}
