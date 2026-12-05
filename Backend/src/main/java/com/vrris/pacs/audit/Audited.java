package com.vrris.pacs.audit;

import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Đánh dấu một method trong tầng service cần ghi audit_log — mọi hành vi đọc, sửa hay duyệt dữ liệu
 * bệnh nhân đều phải có một dòng log. AuditLogAspect đọc annotation này qua AOP và ghi đồng bộ,
 * không gọi tay trong service.
 *
 * patientIdArg và entityIdArg là chỉ số tham số (đếm từ 0) chứa giá trị tương ứng; để -1 khi method
 * không có tham số đó. Khi đó:
 * <ul>
 *   <li>patient_id: service PHẢI tự khai báo qua AuditContext, nếu không cột này sẽ là NULL. Aspect
 *       KHÔNG suy luận patient_id bằng reflection — xem javadoc của AuditLogAspect để biết vì sao.</li>
 *   <li>entity_id: aspect còn lấy được từ AuditContext hoặc từ thuộc tính của giá trị trả về.</li>
 * </ul>
 */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface Audited {

    AuditAction action();

    AuditEntityType entityType();

    /** Chỉ số tham số chứa id bệnh nhân; -1 nghĩa là không có, khi đó phải dùng AuditContext. */
    int patientIdArg() default -1;

    /** Chỉ số tham số chứa id đối tượng; -1 nghĩa là không có. */
    int entityIdArg() default -1;
}
