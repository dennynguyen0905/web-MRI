package com.vrris.pacs.dto.response;

/** Một giường trong danh mục; isOccupied nghĩa là giường đang có bệnh nhân. */
public record BedResponse(
        Long id,
        Long roomId,
        String code,
        Integer bedNo,
        Boolean isOccupied
) {
}
