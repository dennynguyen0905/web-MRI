package com.vrris.pacs.enums;

/**
 * Loại đối tượng bị tác động trong một dòng audit_log (cột audit_log.entity_type).
 *
 * CSDL lưu TÊN (name()), không lưu số thứ tự — nên chỉ được THÊM giá trị mới ở CUỐI danh sách,
 * không đổi tên hay xóa giá trị đã có (dữ liệu audit cũ và bộ lọc entity_type đang dùng tên).
 */
public enum AuditEntityType {
    PATIENT,
    IMAGING_ORDER,
    STUDY,
    REPORT,
    CLINICAL_SNAPSHOT,
    IDENTITY_CONFLICT,
    APP_USER,
    AUDIT_LOG,
    BED_ASSIGNMENT
}
