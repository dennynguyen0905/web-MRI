package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.ReportStatus;

import java.time.LocalDateTime;

/** Báo cáo hiện hành (version cao nhất) của một ca chụp, rút gọn cho dòng thời gian hồ sơ bệnh nhân. */
public record PatientTimelineReport(
        Integer version,
        ReportStatus status,
        String technique,
        String findings,
        String diagnosis,
        String conclusion,
        String recommendation,
        LocalDateTime createdAt,
        LocalDateTime approvedAt
) {
}
