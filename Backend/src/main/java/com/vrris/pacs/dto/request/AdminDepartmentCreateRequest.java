package com.vrris.pacs.dto.request;

import com.vrris.pacs.enums.DepartmentType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Body tạo mới khoa hoặc nhóm chuyên môn. */
public record AdminDepartmentCreateRequest(
        @NotBlank @Size(max = 50) String code,
        @NotBlank @Size(max = 255) String name,
        Long parentId,
        @NotNull DepartmentType type,
        Integer sortOrder,
        Boolean isActive
) {
}
