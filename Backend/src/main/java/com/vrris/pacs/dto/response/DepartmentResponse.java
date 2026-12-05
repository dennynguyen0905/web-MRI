package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.DepartmentType;
/** Một khoa hoặc nhóm trong cây khoa; parent_id để client tự dựng cây. */
public record DepartmentResponse(
        Long id,
        String code,
        String name,
        Long parentId,
        DepartmentType type,
        Integer sortOrder
) {
}
