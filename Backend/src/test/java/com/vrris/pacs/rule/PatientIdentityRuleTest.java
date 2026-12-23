package com.vrris.pacs.rule;

import com.vrris.pacs.enums.Gender;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class PatientIdentityRuleTest {

    @Test
    void gioi_tinh_chi_nhan_nam_hoac_nu() {
        assertThat(PatientIdentityRule.isAcceptedGender(Gender.M)).isTrue();
        assertThat(PatientIdentityRule.isAcceptedGender(Gender.F)).isTrue();
        assertThat(PatientIdentityRule.isAcceptedGender(Gender.O)).isFalse();
        assertThat(PatientIdentityRule.isAcceptedGender(Gender.U)).isFalse();
        assertThat(PatientIdentityRule.isAcceptedGender(null)).isFalse();
    }

    @Test
    void ma_bhxh_phai_co_noi_dung() {
        assertThat(PatientIdentityRule.hasSocialInsuranceNo("HS4010123456789")).isTrue();
        assertThat(PatientIdentityRule.hasSocialInsuranceNo(null)).isFalse();
        assertThat(PatientIdentityRule.hasSocialInsuranceNo("")).isFalse();
        assertThat(PatientIdentityRule.hasSocialInsuranceNo("   ")).isFalse();
    }
}
