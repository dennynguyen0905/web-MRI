package com.vrris.pacs.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.enums.StudyStatus;

import java.time.LocalDateTime;

/**
 * Một ca chụp trong hồ sơ bệnh nhân. report là phiên bản có số version cao nhất của ca, null nếu chưa có
 * báo cáo (luôn có mặt trong JSON, kể cả khi null). hasImage: PACS thật sự đang giữ ảnh của ca (false khi ca không có
 * study_instance_uid hoặc PACS không có study đó); null (bị lược khỏi JSON) khi không hỏi được PACS.
 */
public record PatientTimelineStudy(
        Long studyId,
        String accessionNumber,
        Modality modality,
        String serviceName,
        StudyStatus status,
        @JsonInclude(JsonInclude.Include.NON_NULL) Boolean hasImage,
        LocalDateTime scheduledAt,
        LocalDateTime completedAt,
        @JsonInclude(JsonInclude.Include.ALWAYS) PatientTimelineReport report
) {
}
