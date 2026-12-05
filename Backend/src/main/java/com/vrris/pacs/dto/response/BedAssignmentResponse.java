package com.vrris.pacs.dto.response;

import java.time.LocalDateTime;

/**
 * Khop schema "BedAssignment" trong doc/api/openapi.yaml: mot dot benh nhan nam mot giuong.
 * releasedAt = null khi benh nhan con nam. bedCode/roomCode do service tra cuu roi truyen cho mapper.
 */
public record BedAssignmentResponse(
        Long id,
        Long bedId,
        String bedCode,
        String roomCode,
        Long patientId,
        String visitCode,
        LocalDateTime assignedAt,
        LocalDateTime releasedAt
) {
}
