package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.Modality;

/** Thông tin thiết bị / máy chụp đầy đủ (gồm AE Title, station_name và trạng thái bảo trì). */
public record AdminDeviceResponse(
        Long id,
        String code,
        String name,
        Modality modality,
        Long departmentId,
        String aeTitle,
        String stationName,
        Boolean isActive
) {
}
