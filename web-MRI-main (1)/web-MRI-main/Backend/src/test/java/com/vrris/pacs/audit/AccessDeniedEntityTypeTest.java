package com.vrris.pacs.audit;

import com.vrris.pacs.enu.AuditEntityType;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** RBAC-14: loai doi tuong cua dong ACCESS_DENIED suy tu duong dan bi tu choi. */
class AccessDeniedEntityTypeTest {

    @Test
    void suy_dung_loai_doi_tuong_theo_tien_to_duong_dan() {
        assertThat(AuditLogAspect.entityTypeOf("/audit-logs")).isEqualTo(AuditEntityType.AUDIT_LOG);
        assertThat(AuditLogAspect.entityTypeOf("/patients/5")).isEqualTo(AuditEntityType.PATIENT);
        assertThat(AuditLogAspect.entityTypeOf("/studies/5/transitions")).isEqualTo(AuditEntityType.STUDY);
        assertThat(AuditLogAspect.entityTypeOf("/studies/5/reports/current")).isEqualTo(AuditEntityType.REPORT);
        assertThat(AuditLogAspect.entityTypeOf("/imaging-orders")).isEqualTo(AuditEntityType.IMAGING_ORDER);
        assertThat(AuditLogAspect.entityTypeOf("/identity-conflicts/1/resolution"))
                .isEqualTo(AuditEntityType.IDENTITY_CONFLICT);
    }

    @Test
    void duong_dan_khong_gan_doi_tuong_nao_thi_la_API_ENDPOINT() {
        assertThat(AuditLogAspect.entityTypeOf("/departments")).isEqualTo(AuditEntityType.API_ENDPOINT);
        assertThat(AuditLogAspect.entityTypeOf(null)).isEqualTo(AuditEntityType.API_ENDPOINT);
    }
}
