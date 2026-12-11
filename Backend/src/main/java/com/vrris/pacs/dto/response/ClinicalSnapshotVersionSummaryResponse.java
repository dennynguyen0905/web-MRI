package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.SnapshotSource;

import java.time.LocalDateTime;

/** Một dòng trong lịch sử phiên bản dữ liệu lâm sàng (không kèm payload để danh sách nhẹ). */
public record ClinicalSnapshotVersionSummaryResponse(
        int versionNo,
        SnapshotSource source,
        LocalDateTime editedAt,
        String editedBy,
        String changeNote,
        boolean current
) {
}
