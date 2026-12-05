package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.ConflictResolution;
import com.vrris.pacs.enums.ConflictSource;

import java.time.LocalDateTime;

/** Một bản ghi lệch dữ liệu. Trường người xử lý do service ghép vào sau, không do mapper sinh. */
public record IdentityConflictResponse(
        Long id,
        Long patientId,
        Long orderId,
        ConflictSource source,
        String fieldName,
        String risValue,
        String hisValue,
        LocalDateTime detectedAt,
        ConflictResolution resolution,
        UserRef resolvedBy,
        LocalDateTime resolvedAt
) {
}
