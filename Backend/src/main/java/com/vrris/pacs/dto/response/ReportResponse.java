package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.ReportOrigin;
import com.vrris.pacs.enums.ReportStatus;

import java.time.LocalDateTime;

/**
 * Một phiên bản báo cáo. Người tạo và người duyệt trả về id thô.
 *
 * Riêng createdBy (họ tên người đọc) chỉ có khi đọc báo cáo hiện hành của một ca: phiếu in cần tên người ký. Các
 * chỗ khác để null và trường này không xuất hiện trong JSON.
 */
public record ReportResponse(
        Long id,
        Long studyId,
        Integer version,
        ReportStatus status,
        ReportOrigin origin,
        String technique,
        String findings,
        String diagnosis,
        String conclusion,
        String recommendation,
        Long createdByUserId,
        UserRef createdBy,
        LocalDateTime createdAt,
        Long approvedByUserId,
        LocalDateTime approvedAt
) {
}
