package com.vrris.pacs.dto.request;

import jakarta.validation.constraints.NotNull;

/** Body chuyển trạng thái hoạt động / bảo trì của một giường nội trú. */
public record AdminBedUpdateRequest(
        @NotNull Boolean isActive
) {
}
