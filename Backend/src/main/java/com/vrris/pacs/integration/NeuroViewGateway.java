package com.vrris.pacs.integration;

/**
 * Cổng hỏi TÌNH TRẠNG dịch vụ AI NeuroView. Chỉ đọc trạng thái máy chủ, không gửi ảnh hay thông tin bệnh nhân,
 * không chạy AI (phần tích hợp AI vào luồng RIS vẫn hoãn, H-04).
 *
 * Vì sao đi qua backend: trang RIS mở bằng https thì trình duyệt chặn lời gọi http tới NeuroView, mà NeuroView
 * không có đăng nhập và duyệt được thư mục trên máy chủ nên không được mở ra Internet.
 */
public interface NeuroViewGateway {

    /**
     * @throws com.vrris.pacs.exception.ApiException 502 NEUROVIEW_UNAVAILABLE khi không gọi được dịch vụ
     */
    Status fetchStatus();

    /**
     * @param ready      có đủ chương trình AI và trọng số model
     * @param runningJob mã lượt AI đang chạy; null khi rảnh
     * @param device     cuda hoặc cpu
     */
    record Status(boolean ready, String runningJob, String device, String deviceName, Double vramGb) {
    }
}
