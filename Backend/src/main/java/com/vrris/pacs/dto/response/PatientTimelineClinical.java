package com.vrris.pacs.dto.response;

import com.fasterxml.jackson.databind.JsonNode;
import com.vrris.pacs.enums.SnapshotSource;

import java.time.LocalDateTime;

/**
 * Dữ liệu lâm sàng hiện hành của một chỉ định trong hồ sơ bệnh nhân.
 *
 * payload là object JSON nguyên vẹn của snapshot (không phải chuỗi). updatedAt và updatedBy null nếu chưa ai
 * sửa trong RIS (cùng ý nghĩa với ClinicalSnapshotResponse).
 */
public record PatientTimelineClinical(
        int versionNo,
        SnapshotSource source,
        LocalDateTime updatedAt,
        String updatedBy,
        JsonNode payload
) {
}
