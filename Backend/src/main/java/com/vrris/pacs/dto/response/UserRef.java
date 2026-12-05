package com.vrris.pacs.dto.response;

/** Tham chiếu gọn tới một người dùng, để không đưa toàn bộ bản ghi người dùng ra ngoài API. */
public record UserRef(
        Long id,
        String username,
        String fullName
) {
}
