package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.StudyStatus;

import java.time.LocalDateTime;

/**
 * Chi tiết một ca chụp: các trường của ca cộng bệnh nhân, chỉ định, dịch vụ, máy, khoa,
 * người thực hiện/đọc/duyệt và báo cáo hiện hành.
 */
public record StudyDetailResponse(
        Long id,
        String accessionNumber,
        Long orderId,
        Long serviceItemId,
        Long deviceId,
        StudyStatus status,
        String studyInstanceUid,
        LocalDateTime scheduledAt,
        LocalDateTime startedAt,
        LocalDateTime completedAt,
        LocalDateTime dueAt,
        Long performedByUserId,
        Long readingUserId,
        Long approvingUserId,
        LocalDateTime createdAt,
        LocalDateTime updatedAt,
        PatientResponse patient,
        ImagingOrderResponse order,
        ServiceItemResponse serviceItem,
        DeviceResponse device,
        ReportResponse currentReport,
        DepartmentResponse department,
        UserRef performedBy,
        UserRef readingUser,
        UserRef approvingUser
) {
}
