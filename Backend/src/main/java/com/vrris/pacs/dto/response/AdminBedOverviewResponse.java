package com.vrris.pacs.dto.response;

/** Trạng thái đầy đủ một giường nội trú (gồm thông tin bệnh nhân đang nằm nếu có). */
public record AdminBedOverviewResponse(
        Long id,
        Long roomId,
        String code,
        Integer bedNo,
        Boolean isActive,
        Boolean isOccupied,
        AdminBedOccupantResponse occupant
) {
}
