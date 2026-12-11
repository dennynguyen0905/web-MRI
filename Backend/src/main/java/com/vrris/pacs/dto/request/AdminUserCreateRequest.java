package com.vrris.pacs.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import java.util.List;

/** Body tạo tài khoản nhân sự mới cho màn quản trị hệ thống. */
public record AdminUserCreateRequest(
        @NotBlank @Size(max = 100) String username,
        @NotBlank @Size(min = 8, max = 100) String password,
        @NotBlank @Size(max = 255) String fullName,
        @Size(max = 255) String email,
        Long departmentId,
        @NotEmpty List<String> roles,
        Boolean isActive
) {
}
