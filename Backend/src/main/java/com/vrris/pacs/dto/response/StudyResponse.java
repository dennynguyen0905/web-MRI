package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.StudyStatus;

import java.time.LocalDateTime;

/** Một ca chụp. Người thực hiện, người đọc và người duyệt trả về id thô, không join ra tên người dùng. */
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
        LocalDateTime updatedAt
) {
}
