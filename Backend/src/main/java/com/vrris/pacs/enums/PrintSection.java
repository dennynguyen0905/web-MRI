package com.vrris.pacs.enums;

/**
 * Các phần in được của phiếu kết quả, mỗi phần là một file PDF riêng.
 *
 * FUNCTIONAL là dữ liệu thật của RIS (tên dịch vụ + nội dung báo cáo) và CHỈ in được khi báo cáo hiện hành đã
 * duyệt (APPROVED); chưa duyệt thì PrintService trả 422 PRINT_REPORT_NOT_APPROVED.
 * OVERVIEW, LABS, DRUGS và SURGERY đọc từ clinical_snapshot (nhập tay trong RIS từ V15 hoặc dữ liệu mẫu/HIS);
 * chỉ định chưa có dữ liệu thì vẫn tạo được file nhưng ghi rõ là chưa có dữ liệu.
 */
public enum PrintSection {
    OVERVIEW,
    LABS,
    FUNCTIONAL,
    DRUGS,
    SURGERY
}
