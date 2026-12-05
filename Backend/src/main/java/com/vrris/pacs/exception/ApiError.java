package com.vrris.pacs.exception;

import java.util.List;

/** Dạng JSON lỗi dùng chung của toàn bộ API: mã lỗi, thông báo, và danh sách chi tiết tùy chọn. */
public record ApiError(String code, String message, List<ApiErrorDetail> details) {

    public static ApiError of(String code, String message) {
        return new ApiError(code, message, null);
    }

    public static ApiError of(String code, String message, List<ApiErrorDetail> details) {
        return new ApiError(code, message, details);
    }
}
