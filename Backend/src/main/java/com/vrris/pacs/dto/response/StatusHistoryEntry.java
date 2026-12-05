package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.StudyStatus;

import java.time.LocalDateTime;

/**
 * Một bản ghi lịch sử trạng thái của ca chụp.
 *
 * Có cả đối tượng người thực hiện và hai trường id, tên đăng nhập dạng phẳng, để tương thích ngược
 * với các bản frontend cũ.
 */
public record StatusHistoryEntry(
        Long id,
        Long studyId,
        StudyStatus fromStatus,
        StudyStatus toStatus,
        String transitionCode,
        Long changedByUserId,
        String changedByUsername,
        UserRefResponse changedBy,
        LocalDateTime changedAt,
        String reason,
        String note
) {
    public StatusHistoryEntry(
            Long id,
            Long studyId,
            StudyStatus fromStatus,
            StudyStatus toStatus,
            Long changedByUserId,
            String changedByUsername,
            LocalDateTime changedAt,
            String reason,
            String note
    ) {
        this(
                id,
                studyId,
                fromStatus,
                toStatus,
                null,
                changedByUserId,
                changedByUsername,
                changedByUserId == null ? null : new UserRefResponse(changedByUserId, changedByUsername, changedByUsername),
                changedAt,
                reason,
                note
        );
    }
}
