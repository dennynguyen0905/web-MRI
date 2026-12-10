package com.vrris.pacs.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Body đặt lại mật khẩu do quản trị viên thực hiện. */
public record AdminPasswordResetRequest(
        @NotBlank @Size(min = 6, max = 100) String newPassword
) {
}
