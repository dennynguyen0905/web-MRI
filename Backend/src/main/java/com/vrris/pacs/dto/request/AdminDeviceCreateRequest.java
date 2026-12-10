package com.vrris.pacs.dto.request;

import com.vrris.pacs.enums.Modality;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Body thêm mới thiết bị / máy chụp CĐHA. */
public record AdminDeviceCreateRequest(
        @NotBlank @Size(max = 50) String code,
        @NotBlank @Size(max = 255) String name,
        @NotNull Modality modality,
        @NotNull Long departmentId,
        @Size(max = 16) String aeTitle,
        @Size(max = 64) String stationName,
        Boolean isActive
) {
}
