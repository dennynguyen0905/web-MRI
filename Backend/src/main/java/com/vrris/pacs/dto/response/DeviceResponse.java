package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.Modality;

/** Một máy chụp. Các cột nội bộ như tên station hay cờ đang dùng không trả ra ngoài API. */
public record DeviceResponse(
        Long id,
        String code,
        String name,
        Modality modality,
        Long departmentId,
        String aeTitle
) {
}
