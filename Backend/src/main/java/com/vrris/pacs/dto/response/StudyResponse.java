package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.StudyStatus;

import java.time.LocalDateTime;

/**
 * Một ca chụp. Khi trả về trong danh sách worklist (`GET /studies`), service ghép thêm các đối tượng
 * liên kết (bệnh nhân, chỉ định, dịch vụ, máy, khoa, báo cáo hiện hành, người đọc/duyệt). Ở các ngữ
 * cảnh phẳng (ví dụ trong `ImagingOrderResponse.studies`), các trường liên kết để null và Jackson
 * tự bỏ qua theo cấu hình `default-property-inclusion: non_null`.
 */
public record StudyResponse(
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
        UserRef performedBy,
        UserRef readingUser,
        UserRef approvingUser,
        PatientResponse patient,
        ImagingOrderResponse order,
        ServiceItemResponse serviceItem,
        DeviceResponse device,
        DepartmentResponse department,
        ReportResponse currentReport
) {

    /** Constructor rút gọn 16 trường phẳng, giữ tương thích cho các ngữ cảnh không cần ghép quan hệ. */
    public StudyResponse(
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
            LocalDateTime updatedAt
    ) {
        this(id, accessionNumber, orderId, serviceItemId, deviceId, status, studyInstanceUid,
                scheduledAt, startedAt, completedAt, dueAt, performedByUserId, readingUserId,
                approvingUserId, createdAt, updatedAt,
                null, null, null, null, null, null, null, null, null);
    }

    /** Trả bản sao có gắn đầy đủ thông tin bệnh nhân, chỉ định, dịch vụ, máy, khoa và báo cáo hiện hành. */
    public StudyResponse withWorklistRelations(
            UserRef performedBy,
            UserRef readingUser,
            UserRef approvingUser,
            PatientResponse patient,
            ImagingOrderResponse order,
            ServiceItemResponse serviceItem,
            DeviceResponse device,
            DepartmentResponse department,
            ReportResponse currentReport
    ) {
        return new StudyResponse(
                id, accessionNumber, orderId, serviceItemId, deviceId, status, studyInstanceUid,
                scheduledAt, startedAt, completedAt, dueAt, performedByUserId, readingUserId,
                approvingUserId, createdAt, updatedAt,
                performedBy, readingUser, approvingUser, patient, order, serviceItem, device,
                department, currentReport);
    }
}
