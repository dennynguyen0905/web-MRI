package com.vrris.pacs.rule;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ProductionSecretPolicyTest {

    private static final String STRONG_JWT = "q7Vt0sXc2Lr9pZk4Wm8Hn1Bf6Jd3Ge5Ya0Ux7Ri2Oc9Ts4Pl6Kv8Nw1Mz3Qh5Ej";
    private static final String STRONG_PW = "Zr8!vQ2m#Lt6xKp9Wd";
    private static final String ORIGINS = "https://ris.benhvien.local";

    @Test
    void cau_hinh_manh_khong_co_vi_pham() {
        assertThat(ProductionSecretPolicy.violations(STRONG_JWT, STRONG_PW, STRONG_PW, ORIGINS)).isEmpty();
    }

    @Test
    void jwt_secret_dev_da_commit_bi_chan() {
        List<String> errors = ProductionSecretPolicy.violations(
                "dev-only-secret-khong-dung-cho-production-doi-truoc-khi-deploy-32b", STRONG_PW, STRONG_PW, ORIGINS);
        assertThat(errors).anyMatch(e -> e.contains("jwt.secret") && e.contains("dev"));
    }

    @Test
    void jwt_secret_ngan_bi_chan() {
        assertThat(ProductionSecretPolicy.violations("a".repeat(32), STRONG_PW, STRONG_PW, ORIGINS))
                .anyMatch(e -> e.contains("ngan hon"));
    }

    @Test
    void mat_khau_db_dev_bi_chan_va_khong_lo_gia_tri_trong_thong_diep() {
        List<String> errors = ProductionSecretPolicy.violations(STRONG_JWT, "ris_dev_pw", STRONG_PW, ORIGINS);
        assertThat(errors).anyMatch(e -> e.startsWith("spring.datasource.password"));
        assertThat(errors).noneMatch(e -> e.contains("ris_dev_pw"));
    }

    @Test
    void gia_tri_mau_tu_env_example_bi_chan() {
        assertThat(ProductionSecretPolicy.violations(STRONG_JWT, "CHANGEME-db-password-xyz", STRONG_PW, ORIGINS))
                .anyMatch(e -> e.startsWith("spring.datasource.password"));
    }

    @Test
    void thieu_mat_khau_pacs_bi_chan() {
        assertThat(ProductionSecretPolicy.violations(STRONG_JWT, STRONG_PW, "", ORIGINS))
                .anyMatch(e -> e.equals("app.pacs.password trong"));
    }

    @Test
    void cors_localhost_hoac_wildcard_bi_chan() {
        assertThat(ProductionSecretPolicy.violations(STRONG_JWT, STRONG_PW, STRONG_PW,
                "https://ris.benhvien.local, http://localhost:*"))
                .anyMatch(e -> e.contains("localhost"));
        assertThat(ProductionSecretPolicy.violations(STRONG_JWT, STRONG_PW, STRONG_PW, "*"))
                .anyMatch(e -> e.contains("wildcard"));
    }

    @Test
    void null_duoc_xem_la_trong() {
        assertThat(ProductionSecretPolicy.violations(null, null, null, null)).hasSize(4);
    }
}
