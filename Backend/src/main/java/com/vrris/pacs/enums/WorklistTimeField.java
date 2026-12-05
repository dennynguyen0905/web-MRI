package com.vrris.pacs.enums;

/**
 * Chọn cột thời gian mà khoảng date_from/date_to áp vào khi lọc worklist.
 * Chỉ dùng cho tham số truy vấn, không lưu CSDL.
 */
public enum WorklistTimeField {
    /** study.scheduled_at — mặc định. */
    SCHEDULED,
    /** imaging_order.ordered_at. */
    ORDERED,
    /** study.completed_at. */
    COMPLETED
}
