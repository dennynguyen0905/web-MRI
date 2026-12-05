package com.vrris.pacs.dao;

/**
 * Bộ đếm tuần tự theo khóa, dùng để sinh accession_number và order_code NGUYÊN TỬ.
 *
 * Thay cho cách cũ "đếm số bản ghi trong ngày rồi cộng một", vì hai request đồng thời sẽ sinh trùng số.
 * Phải gọi trong một transaction đang mở: hai câu SQL bên dưới dùng cùng connection.
 */
public interface DailySequenceDao {

    /** Tăng và trả về giá trị tiếp theo của khóa; bắt đầu từ 1 nếu khóa chưa có. */
    int next(String sequenceKey);
}
