package com.vrris.pacs.dto.request;

import jakarta.validation.constraints.Size;

import java.util.List;

/** Body cập nhật thông tin, vai trò hoặc trạng thái hoạt động của tài khoản. */
public record AdminUserUpdateRequest(
        @Size(max = 255) String fullName,
        @Size(max = 255) String email,
        Long departmentId,
        Boolean clearDepartment,
        List<String> roles,
        Boolean isActive
) {
}
