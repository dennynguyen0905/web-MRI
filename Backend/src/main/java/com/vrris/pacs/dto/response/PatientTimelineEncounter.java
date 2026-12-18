package com.vrris.pacs.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.vrris.pacs.enums.PatientClass;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Một lần chỉ định chụp trong hồ sơ bệnh nhân.
 *
 * clinicalRestricted = true khi người gọi là CLINICIAN nhưng chỉ định không do chính họ chỉ định (D34):
 * vẫn trả phần đầu chỉ định, ca chụp và báo cáo, riêng dữ liệu lâm sàng bị giấu (clinical = null) thay vì
 * trả 403 cho cả hồ sơ. Chỉ định chưa có dữ liệu lâm sàng thì clinical = null và clinicalRestricted = false.
 *
 * clinical luôn có mặt trong JSON, kể cả khi null, để client phân biệt được "chưa có" với thiếu khóa.
 */
public record PatientTimelineEncounter(
        Long orderId,
        String orderCode,
        String visitCode,
        LocalDateTime orderedAt,
        PatientClass patientClass,
        String orderingDepartmentName,
        String orderingDoctorName,
        String clinicalDiagnosis,
        String room,
        String bed,
        List<PatientTimelineStudy> studies,
        @JsonInclude(JsonInclude.Include.ALWAYS) PatientTimelineClinical clinical,
        boolean clinicalRestricted
) {
}
