package com.vrris.pacs.dto.response;

import java.util.List;

/** Tổng quan một buồng nội trú cùng danh sách tất cả giường bên trong cho sơ đồ quản trị. */
public record AdminRoomOverviewResponse(
        Long id,
        String code,
        Integer floorNo,
        Long departmentId,
        Boolean isActive,
        Boolean isFull,
        List<AdminBedOverviewResponse> beds
) {
}
