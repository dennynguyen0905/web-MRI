package com.vrris.pacs.dto.response;

import java.util.List;

/** Một trang danh sách bệnh nhân: thông tin phân trang cộng danh sách bản ghi. */
public record PatientPageResponse(
        int page,
        int pageSize,
        long total,
        List<PatientResponse> items
) {
}
