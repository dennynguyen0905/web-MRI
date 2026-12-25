package com.vrris.pacs.dto.request;

import org.springframework.web.bind.annotation.BindParam;

import java.util.List;

/**
 * Tham số lọc worklist theo dịch vụ chụp: hai ô "Chỉ định" và "Bộ phận chụp" trên hàng lọc của giao diện.
 *
 * Gom thành một đối tượng để endpoint worklist không vượt giới hạn số tham số của Checkstyle;
 * {@link BindParam} giữ tên query snake_case của hợp đồng API.
 *
 * @param serviceItemId dịch vụ được chỉ định (query {@code service_item_id})
 * @param bodyPart      bộ phận chụp của dịch vụ (query {@code body_part}), khớp nguyên giá trị trong danh mục
 */
public record WorklistServiceParams(
        @BindParam("service_item_id") List<Long> serviceItemId,
        @BindParam("body_part") List<String> bodyPart
) {
}
