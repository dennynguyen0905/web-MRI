package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.OrderSource;
import com.vrris.pacs.enums.PatientClass;
import com.vrris.pacs.enums.SyncStatus;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

/**
 * Một chỉ định chụp.
 *
 * Danh sách ca chụp do service lấy rồi truyền vào mapper, mapper không tự nạp: logic nghiệp vụ nằm ở service.
 *
 * orderedAt không kèm múi giờ (theo múi giờ của máy chủ); orderedAtUtc là cùng thời điểm đó ở dạng tuyệt đối, để
 * phiếu in của trình duyệt đổi đúng sang giờ Việt Nam.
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
        Instant orderedAtUtc,
        List<StudyResponse> studies,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}
