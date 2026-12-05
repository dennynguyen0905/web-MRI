package com.vrris.pacs.dto.response;

/** Tham chiếu người dùng rút gọn, dùng trong các response có kèm người thực hiện. */
public record UserRefResponse(
        Long id,
        String username,
        String fullName
) {
}
