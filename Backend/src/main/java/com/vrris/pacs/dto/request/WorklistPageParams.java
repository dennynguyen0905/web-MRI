package com.vrris.pacs.dto.request;

import org.springframework.web.bind.annotation.BindParam;

/**
 * Tham số phân trang và sắp xếp của worklist. Gom lại để endpoint worklist không vượt giới hạn số tham
 * số của Checkstyle; {@link BindParam} giữ tên query snake_case của hợp đồng API.
 *
 * @param page     số trang, bắt đầu từ 1
 * @param pageSize số dòng mỗi trang (query {@code page_size})
 * @param sort     {@code <field>,<asc|desc>}
 */
public record WorklistPageParams(
        Integer page,
        @BindParam("page_size") Integer pageSize,
        String sort
) {
}
