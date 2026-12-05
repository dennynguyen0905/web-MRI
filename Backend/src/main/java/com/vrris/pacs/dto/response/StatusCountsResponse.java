package com.vrris.pacs.dto.response;

import java.util.Map;

/** Số ca chụp theo từng trạng thái, dùng cho dãy tab của worklist. */
public record StatusCountsResponse(
        long total,
        Map<String, Long> byStatus
) {
}
