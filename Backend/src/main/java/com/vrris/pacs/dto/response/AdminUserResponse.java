package com.vrris.pacs.dto.response;

import java.time.LocalDateTime;
import java.util.List;

/** Thông tin đầy đủ của một tài khoản người dùng dành cho quản trị viên. */
public record AdminUserResponse(
        Long id,
        String username,
        String fullName,
        String email,
        Long departmentId,
        Boolean isActive,
        LocalDateTime createdAt,
        List<String> roles
) {
}
