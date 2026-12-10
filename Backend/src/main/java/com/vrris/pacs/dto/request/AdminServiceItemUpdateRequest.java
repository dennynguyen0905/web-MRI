package com.vrris.pacs.dto.request;

import com.vrris.pacs.enums.Modality;
import jakarta.validation.constraints.Size;

/** Body cập nhật dịch vụ kỹ thuật CĐHA. */
public record AdminServiceItemUpdateRequest(
        @Size(max = 255) String name,
        Modality modality,
        @Size(max = 100) String bodyPart,
        Boolean isActive
) {
}
