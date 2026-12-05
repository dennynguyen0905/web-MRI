package com.vrris.pacs.exception;

/** Một chi tiết lỗi: trường nào và sai thế nào. */
public record ApiErrorDetail(String field, String issue) {
}
