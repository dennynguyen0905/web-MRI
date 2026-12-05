package com.vrris.pacs.enums;

/**
 * Các phần in được của phiếu kết quả, mỗi phần là một file PDF riêng.
 *
 * Hiện chỉ FUNCTIONAL là dữ liệu thật của RIS (tên dịch vụ + nội dung báo cáo).
 * OVERVIEW và LABS đọc từ clinical_snapshot; DRUGS và SURGERY còn rỗng, chờ tích hợp HIS —
 * vẫn tạo được file nhưng ghi rõ là chưa có dữ liệu.
 */
public enum PrintSection {
    OVERVIEW,
    LABS,
    FUNCTIONAL,
    DRUGS,
    SURGERY
}
