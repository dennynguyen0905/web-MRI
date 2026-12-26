package com.vrris.pacs.enums;

/**
 * Hành động được ghi vào cột audit_log.action.
 *
 * LOGIN_FAILED và ACCESS_DENIED chỉ được ghi khi một thao tác @Audited thất bại vì lý do bảo mật
 * (sai mật khẩu, bị từ chối quyền) — xem AuditLogAspect. ACCESS_DENIED còn được ghi khi @PreAuthorize ở
 * controller từ chối — xem AccessDeniedAuditListener.
 */
public enum AuditAction {
    READ,
    VIEW_IMAGE,
    CREATE,
    UPDATE,
    DELETE,
    STATUS_CHANGE,
    LOGIN,
    PRINT,
    EXPORT,
    LOGIN_FAILED,
    ACCESS_DENIED,
    UPLOAD_IMAGE
}
