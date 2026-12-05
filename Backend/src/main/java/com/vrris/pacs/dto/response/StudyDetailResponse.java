package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.StudyStatus;

import java.time.LocalDateTime;

/**
 * Chi tiết một ca chụp: các trường của ca cộng bệnh nhân, chỉ định, dịch vụ, máy và báo cáo hiện hành.
 *
 * Máy và báo cáo có thể null, vì ca có thể chưa gán máy và chưa có báo cáo. Người thực hiện, người đọc
 * và người duyệt trả về id thô.
 *
 * Service ghép record này từ ca chụp cùng các DAO liên quan trong MỘT request, với số truy vấn cố
 * định — không N+1.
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
        ReportResponse currentReport
) {
}
