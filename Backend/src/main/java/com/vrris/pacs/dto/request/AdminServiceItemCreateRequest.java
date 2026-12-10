package com.vrris.pacs.dto.request;

import com.vrris.pacs.enums.Modality;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Body tạo mới danh mục dịch vụ kỹ thuật CĐHA. */
public record AdminServiceItemCreateRequest(
        @NotBlank @Size(max = 50) String code,
        @NotBlank @Size(max = 255) String name,
        @NotNull Modality modality,
        @Size(max = 100) String bodyPart,
        Boolean isActive
) {
}
