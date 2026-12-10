package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.DepartmentType;

/** Thông tin khoa/nhóm chuyên môn kèm cờ hoạt động cho màn quản trị danh mục. */
public record AdminDepartmentResponse(
        Long id,
        String code,
        String name,
        Long parentId,
        DepartmentType type,
        Integer sortOrder,
        Boolean isActive
) {
}
