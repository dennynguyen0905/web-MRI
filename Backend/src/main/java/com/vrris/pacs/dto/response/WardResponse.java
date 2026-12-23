package com.vrris.pacs.dto.response;

import java.util.List;

/**
 * Một khoa lâm sàng trong cây bên trái worklist ({@code GET /wards}): buồng, giường và số ca chụp khớp bộ
 * lọc worklist hiện tại ở từng nút.
 *
 * @param departmentId     id khoa — cũng là giá trị gửi lại trong {@code ordering_department_id}
 * @param code             mã khoa, ví dụ {@code CC}
 * @param name             tên khoa
 * @param roomCount        số buồng đang dùng
 * @param bedCount         số giường đang dùng
 * @param occupiedBedCount số giường đang có bệnh nhân
 * @param studyCount       số ca do khoa chỉ định hoặc của bệnh nhân đang nằm buồng của khoa
 * @param rooms            buồng của khoa
 */
public record WardResponse(
        Long departmentId,
        String code,
        String name,
        int roomCount,
        int bedCount,
        int occupiedBedCount,
        long studyCount,
        List<WardRoomResponse> rooms
) {
}
