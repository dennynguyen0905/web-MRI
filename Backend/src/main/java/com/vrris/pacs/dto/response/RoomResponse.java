package com.vrris.pacs.dto.response;

/** Một buồng trong danh mục; isFull nghĩa là buồng đã hết chỗ. */
public record RoomResponse(
        Long id,
        String code,
        Integer floorNo,
        Long departmentId,
        Boolean isFull
) {
}
