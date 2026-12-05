package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.Modality;

/** Một dịch vụ chẩn đoán hình ảnh. Cờ đang dùng là cột nội bộ, không trả ra ngoài API. */
public record ServiceItemResponse(
        Long id,
        String code,
        String name,
        Modality modality,
        String bodyPart
) {
}
