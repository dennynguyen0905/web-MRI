package com.vrris.pacs.service;

import com.vrris.pacs.dto.request.WorklistFilterRequest;
import com.vrris.pacs.dto.response.WardResponse;

import java.util.List;

/** Cây khoa lâm sàng (Khoa → Buồng → Giường) ở thanh bên trái worklist. */
public interface WardService {

    /**
     * Các khoa lâm sàng — khoa gốc đang dùng không có máy chụp nào trong nhánh (Cấp cứu, Nội, Ngoại…) — kèm
     * buồng, giường đang dùng, số giường đang có người và số ca chụp ở từng nút.
     *
     * <p>Số ca tính trên các ca khớp bộ lọc worklist (tab, trạng thái, máy, thời gian, tìm kiếm…) chuẩn hóa
     * đúng như {@code GET /studies}; điều kiện vị trí trong bộ lọc bị bỏ qua vì vị trí chính là chiều nhóm.
     * Cách một ca được tính vào nút: xem {@code rule.WardTreeRule}.
     */
    List<WardResponse> getWardTree(WorklistFilterRequest filter);
}
