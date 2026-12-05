package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.ReportOrigin;
import com.vrris.pacs.enums.ReportStatus;

import java.time.LocalDateTime;

/** Một phiên bản báo cáo. Người tạo và người duyệt trả về id thô, không join ra thông tin người dùng. */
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
        LocalDateTime createdAt,
        Long approvedByUserId,
        LocalDateTime approvedAt
) {
}
