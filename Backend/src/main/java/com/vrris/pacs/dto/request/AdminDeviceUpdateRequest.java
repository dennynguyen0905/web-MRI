package com.vrris.pacs.dto.request;

import com.vrris.pacs.enums.Modality;
import jakarta.validation.constraints.Size;

/** Body cập nhật máy chụp CĐHA hoặc bật/tắt trạng thái bảo trì. */
public record AdminDeviceUpdateRequest(
        @Size(max = 255) String name,
        Modality modality,
        Long departmentId,
        @Size(max = 16) String aeTitle,
        @Size(max = 64) String stationName,
        Boolean isActive
) {
}
