package com.vrris.pacs.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.enums.StudyStatus;

import java.time.LocalDateTime;

/**
 * Một ca chụp trong hồ sơ bệnh nhân. report là phiên bản có số version cao nhất của ca, null nếu chưa có
 * báo cáo (luôn có mặt trong JSON, kể cả khi null).
 */
public record PatientTimelineStudy(
        Long studyId,
        String accessionNumber,
        Modality modality,
        String serviceName,
        StudyStatus status,
        LocalDateTime scheduledAt,
        LocalDateTime completedAt,
        @JsonInclude(JsonInclude.Include.ALWAYS) PatientTimelineReport report
) {
}
