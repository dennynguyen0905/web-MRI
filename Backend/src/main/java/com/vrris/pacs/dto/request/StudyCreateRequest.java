package com.vrris.pacs.dto.request;

import jakarta.validation.constraints.NotNull;

import java.time.LocalDateTime;

/** Body tạo ca chụp. Không nhận accession_number (server sinh) và không nhận trạng thái. */
public record StudyCreateRequest(
        @NotNull Long serviceItemId,
        Long deviceId,
        @NotNull LocalDateTime scheduledAt
) {
}
