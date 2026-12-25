package com.vrris.pacs.dto;

import com.vrris.pacs.dto.request.StudyUpdateRequest;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

/** study_instance_uid theo dạng DICOM UID — regex viết không lặp nhóm nhưng phải khớp y như bản cũ. */
class StudyUpdateRequestValidationTest {

    private static final Validator VALIDATOR = Validation.buildDefaultValidatorFactory().getValidator();

    private static boolean valid(String uid) {
        return VALIDATOR.validate(new StudyUpdateRequest(null, null, null, null, null, uid)).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"1", "1.2.840.10008.1", "2.25.123456789", "10.0.0.1"})
    void chap_nhan_uid_hop_le(String uid) {
        assertThat(valid(uid)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", ".1", "1.", "1..2", "1.a", "a1", "1 .2", "-1"})
    void tu_choi_uid_sai_dang(String uid) {
        assertThat(valid(uid)).isFalse();
    }

    @Test
    void null_la_giu_nguyen_va_qua_64_ky_tu_bi_tu_choi() {
        assertThat(valid(null)).isTrue();
        assertThat(valid("1." + "2".repeat(63))).isFalse();
    }

    @Test
    void chuoi_rat_dai_khong_lam_tran_stack() {
        // Bản regex cũ lặp nhóm có thể StackOverflowError với chuỗi rất dài; bản mới chỉ trả "sai".
        assertThat(valid("1.2".repeat(20_000))).isFalse();
    }
}
