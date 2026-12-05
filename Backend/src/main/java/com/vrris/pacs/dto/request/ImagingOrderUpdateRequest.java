package com.vrris.pacs.dto.request;

import com.vrris.pacs.enums.PatientClass;

/** Body sửa chỉ định; trường null nghĩa là giữ nguyên. Không đổi được bệnh nhân, mã phiếu, ca chụp. */
public record ImagingOrderUpdateRequest(
        String visitCode,
        Long orderingDepartmentId,
        String orderingDoctorName,
        PatientClass patientClass,
        String room,
        String bed,
        String clinicalDiagnosis
) {
}
