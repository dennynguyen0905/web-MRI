package com.vrris.pacs.dto.response;

/**
 * Khop schema "Room" trong doc/api/openapi.yaml. JSON snake_case qua
 * spring.jackson.property-naming-strategy=SNAKE_CASE. isFull = buong het cho
 * (rule.RoomOccupancyRule). Khong import model (luat L2) - mapper.RoomMapper lam viec do.
 */
public record RoomResponse(
        Long id,
        String code,
        Integer floorNo,
        Long departmentId,
        Boolean isFull
) {
}
