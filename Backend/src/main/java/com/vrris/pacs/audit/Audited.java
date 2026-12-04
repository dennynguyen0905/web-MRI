package com.vrris.pacs.audit;

import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Danh dau method trong service.impl can ghi audit_log (README nguyen tac bat bien: moi hanh vi
 * doc/sua/duyet du lieu benh nhan deu phai ghi audit log). AuditLogAspect doc annotation nay qua
 * AOP, dong bo (da xac nhan 2026-11-05, doc/15-kien-truc-backend.md muc 10) - khong goi tay trong
 * service.
 *
 * patientIdArg/entityIdArg: chi so tham so (dem tu 0) chua patient_id/entity_id. Dat -1 (mac dinh)
 * khi method khong co tham so tuong ung - khi do:
 * <ul>
 *   <li>patient_id: service PHAI goi {@code AuditContext.recordPatientId(...)}; neu khong goi thi
 *       cot nay la NULL. Tu 2026-12-05 AuditLogAspect khong con suy luan patient_id bang reflection
 *       (doc thuoc tinh "patientId" cua gia tri tra ve / cua cac tham so) - xem Javadoc
 *       AuditLogAspect.resolvePatientId de biet vi sao.</li>
 *   <li>entity_id: aspect con lay tu {@code AuditContext.recordEntityId(...)} hoac thuoc tinh
 *       entityId/studyId/id cua gia tri tra ve.</li>
 * </ul>
 */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface Audited {

    AuditAction action();

    AuditEntityType entityType();

    /** Chi so tham so chua patient_id (kieu Long/Number); -1 = khong co -> dung AuditContext. */
    int patientIdArg() default -1;

    /** Chi so tham so chua entity_id (kieu Long/Number); -1 = khong co. */
    int entityIdArg() default -1;
}
