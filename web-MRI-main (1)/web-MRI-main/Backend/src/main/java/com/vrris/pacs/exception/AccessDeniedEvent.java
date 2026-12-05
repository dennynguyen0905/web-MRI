package com.vrris.pacs.exception;

/**
 * Phat ra moi khi API tra 403 (RBAC-14, IN-15) - GlobalExceptionHandler phat, audit.AuditLogAspect
 * nghe va ghi audit_log action = ACCESS_DENIED (nguoi goi, endpoint, ly do).
 *
 * Dung event thay vi goi thang audit/: audit/ da phu thuoc exception/ (ApiException), goi nguoc
 * lai se tao vong phu thuoc giua hai package (ArchUnit L7).
 *
 * @param httpMethod GET/POST/...
 * @param path       URI tuong doi voi context-path (vi du "/audit-logs")
 * @param errorCode  ma loi tra ve (FORBIDDEN, APPROVER_CANNOT_BE_READER...)
 * @param reason     ly do tu choi (message cua exception)
 */
public record AccessDeniedEvent(String httpMethod, String path, String errorCode, String reason) {
}
