package com.vrris.pacs.dto.request;

import com.vrris.pacs.enums.ConflictResolution;
import jakarta.validation.constraints.NotNull;

/**
 * Body xử lý một bản ghi lệch dữ liệu.
 *
 * manual_value bắt buộc khi chọn cách nhập tay; điều kiện này kiểm ở tầng service vì là luật nghiệp
 * vụ, không phải kiểm định dạng.
 */
public record ConflictResolutionRequest(
        @NotNull ConflictResolution resolution,
        String manualValue,
        String note
) {
}
