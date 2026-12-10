package com.vrris.pacs.dto.request;

import com.vrris.pacs.enums.DepartmentType;
import jakarta.validation.constraints.Size;

/** Body cập nhật thông tin khoa/nhóm chuyên môn. */
public record AdminDepartmentUpdateRequest(
        @Size(max = 255) String name,
        Long parentId,
        Boolean clearParent,
        DepartmentType type,
        Integer sortOrder,
        Boolean isActive
) {
}
