package com.vrris.pacs.exception;

import org.springframework.http.HttpStatus;

/** Exception nghiệp vụ dùng chung, mang theo mã lỗi và HTTP status sẽ trả về. */
public class ApiException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    public ApiException(HttpStatus status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return code;
    }
}
