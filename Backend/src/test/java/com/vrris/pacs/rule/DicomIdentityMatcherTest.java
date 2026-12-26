package com.vrris.pacs.rule;

import com.vrris.pacs.rule.DicomIdentityMatcher.Mismatch;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Thuần JUnit 5, không cần Spring context - rule/ không phụ thuộc framework (R-05). */
class DicomIdentityMatcherTest {

    @Test
    void khop_het_thi_khong_lech() {
        assertThat(DicomIdentityMatcher.compare("ACC1", "BN1", "1.2.3", "ACC1", "BN1", "1.2.3")).isEmpty();
    }

    @Test
    void bo_qua_khoang_trang_thua() {
        assertThat(DicomIdentityMatcher.compare("ACC1", " BN1", null, "ACC1 ", "BN1", "1.2.3")).isEmpty();
    }

    @Test
    void tag_trong_trong_file_khong_phai_lech() {
        assertThat(DicomIdentityMatcher.compare("ACC1", "BN1", "1.2.3", null, "", "  ")).isEmpty();
    }

    @Test
    void ca_chua_co_uid_thi_khong_co_gi_de_so() {
        assertThat(DicomIdentityMatcher.compare("ACC1", "BN1", null, "ACC1", "BN1", "9.9.9")).isEmpty();
    }

    @Test
    void lech_accession_va_patient_id_theo_dung_thu_tu() {
        List<Mismatch> result = DicomIdentityMatcher.compare("ACC1", "BN1", null, "ACC2", "BN2", "9.9.9");

        assertThat(result).containsExactly(
                new Mismatch("accession_number", "ACC1", "ACC2"),
                new Mismatch("patient_code", "BN1", "BN2"));
    }

    @Test
    void ca_da_co_uid_ma_file_mang_uid_khac_la_lech() {
        List<Mismatch> result = DicomIdentityMatcher.compare("ACC1", "BN1", "1.2.3", "ACC1", "BN1", "9.9.9");

        assertThat(result).containsExactly(new Mismatch("study_instance_uid", "1.2.3", "9.9.9"));
    }
}
