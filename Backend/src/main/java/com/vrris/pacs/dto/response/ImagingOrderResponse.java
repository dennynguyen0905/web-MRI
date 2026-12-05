package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.OrderSource;
import com.vrris.pacs.enums.PatientClass;
import com.vrris.pacs.enums.SyncStatus;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Một chỉ định chụp.
 *
 * Danh sách ca chụp do service ghép vào sau, không do mapper sinh: logic nghiệp vụ nằm ở service.
 */
public record ImagingOrderResponse(
        Long id,
        String orderCode,
        Long patientId,
        String visitCode,
        OrderSource source,
        String hisOrderId,
        SyncStatus syncStatus,
        Long orderingDepartmentId,
        String orderingDoctorName,
        PatientClass patientClass,
        String room,
        String bed,
        String clinicalDiagnosis,
        LocalDateTime orderedAt,
        List<StudyResponse> studies,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}
