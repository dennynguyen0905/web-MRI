package com.vrris.pacs.exception;

/**
 * Sự kiện phát ra khi một request bị từ chối quyền (403), để tầng audit ghi lại (RBAC-14, IN-15).
 *
 * <p><b>Vì sao đi vòng qua sự kiện thay vì gọi thẳng.</b> Chỗ bắt được 403 của {@code @PreAuthorize}
 * là {@link GlobalExceptionHandler} trong package {@code exception}, nhưng việc ghi audit thuộc
 * package {@code audit} — mà {@code audit} đã phụ thuộc {@code exception} (nó bắt
 * {@code ApiException}). Gọi thẳng chiều ngược lại sẽ tạo vòng phụ thuộc giữa hai package và làm
 * luật ArchUnit L7 đỏ. Phát sự kiện giữ đúng một chiều: {@code audit} nghe {@code exception}.
 *
 * <p>Người nghe chạy <b>đồng bộ</b> (mặc định của {@code @EventListener}), đúng yêu cầu "audit ghi
 * đồng bộ" ở AGENTS.md mục 4.
 *
 * @param httpMethod phương thức HTTP của request bị từ chối, ví dụ "GET"
 * @param path       đường dẫn bị từ chối, ví dụ "/api/v1/audit-logs"
 * @param errorCode  mã lỗi trả về cho client, hiện luôn là "FORBIDDEN"
 */
public record AccessDeniedAuditEvent(String httpMethod, String path, String errorCode) {
}
