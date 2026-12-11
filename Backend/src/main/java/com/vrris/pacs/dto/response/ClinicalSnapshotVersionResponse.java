package com.vrris.pacs.dto.response;

import com.fasterxml.jackson.databind.JsonNode;
import com.vrris.pacs.enums.SnapshotSource;

import java.time.LocalDateTime;

/** Một phiên bản cụ thể của dữ liệu lâm sàng, kèm payload đầy đủ (để xem lại hoặc khôi phục). */
public record ClinicalSnapshotVersionResponse(
        Long orderId,
        int versionNo,
        SnapshotSource source,
        LocalDateTime editedAt,
        String editedBy,
        String changeNote,
        boolean current,
        JsonNode payload
) {
}
