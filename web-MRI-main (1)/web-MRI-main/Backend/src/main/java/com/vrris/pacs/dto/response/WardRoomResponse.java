package com.vrris.pacs.dto.response;

import java.util.List;

/**
 * Khop schema "WardRoom" trong doc/api/openapi.yaml: buong kem san danh sach giuong dang hoat dong
 * (Frontend chi can mot lan goi GET /rooms de dung ca hai dropdown buong -> giuong).
 */
public record WardRoomResponse(
        Long id,
        Long departmentId,
        String code,
        String name,
        Integer sortOrder,
        List<WardBedResponse> beds
) {
}
