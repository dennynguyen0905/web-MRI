package com.vrris.pacs.dto.request;

/** Body cập nhật khoa quản lý hoặc trạng thái hoạt động của buồng nội trú. */
public record AdminRoomUpdateRequest(
        Long departmentId,
        Boolean isActive
) {
}
