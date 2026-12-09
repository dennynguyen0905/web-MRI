package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.Modality;

/** Thông tin dịch vụ kỹ thuật CĐHA đầy đủ cho màn quản trị danh mục. */
public record AdminServiceItemResponse(
        Long id,
        String code,
        String name,
        Modality modality,
        String bodyPart,
        Boolean isActive
) {
}
