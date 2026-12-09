package com.vrris.pacs.dto.response;

import java.time.LocalDateTime;

/** Thông tin bệnh nhân đang nằm tại một giường nội trú. */
public record AdminBedOccupantResponse(
        Long assignmentId,
        Long patientId,
        String patientCode,
        String patientName,
        String visitCode,
        LocalDateTime assignedAt
) {
}
