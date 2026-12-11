package com.vrris.pacs.dto.response;

import com.fasterxml.jackson.databind.JsonNode;
import com.vrris.pacs.enums.SnapshotSource;

import java.time.LocalDateTime;

/**
 * Dữ liệu lâm sàng của một chỉ định.
 *
 * payload trả về dạng object JSON, không phải chuỗi: service parse cột payload trước khi dựng record này.
 * versionNo là phiên bản hiện hành (client gửi lại làm base_version khi sửa); updatedAt/updatedBy null nếu
 * chưa ai sửa trong RIS.
 */
public record ClinicalSnapshotResponse(
        Long orderId,
        SnapshotSource source,
        LocalDateTime fetchedAt,
        JsonNode payload,
        int versionNo,
        LocalDateTime updatedAt,
        String updatedBy
) {
}
