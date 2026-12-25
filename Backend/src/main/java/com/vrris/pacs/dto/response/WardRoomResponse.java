package com.vrris.pacs.dto.response;

import java.util.List;

/**
 * Một buồng trong cây khoa lâm sàng.
 *
 * @param id               id buồng
 * @param code             mã buồng, ví dụ {@code 103} — giá trị gửi lại trong {@code room}
 * @param floorNo          tầng
 * @param isFull           hết chỗ: mọi giường đang dùng đều có người
 * @param bedCount         số giường đang dùng
 * @param occupiedBedCount số giường đang có bệnh nhân
 * @param studyCount       số ca có phiếu ghi buồng này hoặc của bệnh nhân đang nằm buồng này
 * @param beds             giường của buồng
 */
public record WardRoomResponse(
        Long id,
        String code,
        int floorNo,
        boolean isFull,
        int bedCount,
        int occupiedBedCount,
        long studyCount,
        List<WardBedResponse> beds
) {
}
