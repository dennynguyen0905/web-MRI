package com.vrris.pacs.dto.response;

import java.time.LocalDateTime;

/**
 * Một đợt bệnh nhân nằm một giường. releasedAt bằng null khi bệnh nhân còn nằm.
 *
 * Mã buồng và mã giường do service tra cứu rồi truyền cho mapper.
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
