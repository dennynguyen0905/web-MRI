package com.vrris.pacs.dto.request;

import jakarta.validation.constraints.NotNull;

/** Body thêm một giường mới vào buồng nội trú. */
public record AdminBedCreateRequest(
        @NotNull Integer bedNo,
        Boolean isActive
) {
}
