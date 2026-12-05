package com.vrris.pacs.dto.response;

/**
 * Khop schema "Bed" trong doc/api/openapi.yaml. isOccupied = giuong dang co benh nhan.
 * Khong import model (luat L2) - mapper.BedMapper lam viec do.
 */
public record BedResponse(
        Long id,
        Long roomId,
        String code,
        Integer bedNo,
        Boolean isOccupied
) {
}
