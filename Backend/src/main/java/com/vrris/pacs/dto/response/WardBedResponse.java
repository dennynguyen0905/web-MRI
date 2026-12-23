package com.vrris.pacs.dto.response;

/**
 * Một giường trong cây khoa lâm sàng.
 *
 * @param id         id giường
 * @param code       mã giường, ví dụ {@code 103.2} — giá trị gửi lại trong {@code bed}
 * @param bedNo      số giường trong buồng
 * @param isOccupied đang có bệnh nhân (lượt xếp giường còn mở)
 * @param studyCount số ca có phiếu ghi giường này hoặc của bệnh nhân đang nằm giường này
 */
public record WardBedResponse(
        Long id,
        String code,
        int bedNo,
        boolean isOccupied,
        long studyCount
) {
}
