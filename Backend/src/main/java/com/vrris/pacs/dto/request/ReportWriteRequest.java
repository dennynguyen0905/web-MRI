package com.vrris.pacs.dto.request;

/**
 * Body lưu nội dung báo cáo.
 *
 * Lưu nháp không bắt buộc đủ trường, nên ở đây không kiểm trường rỗng; điều kiện phải có cách thức
 * chụp và kết luận chỉ áp dụng khi chuyển ca sang trạng thái đã đọc.
 */
public record ReportWriteRequest(
        String technique,
        String findings,
        String diagnosis,
        String conclusion,
        String recommendation
) {
}
