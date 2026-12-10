package com.vrris.pacs.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Body thêm mới buồng nội trú kèm số giường khởi tạo tùy chọn. */
public record AdminRoomCreateRequest(
        @NotBlank @Size(max = 10) String code,
        @NotNull Long departmentId,
        Integer initialBedCount,
        Boolean isActive
) {
}
