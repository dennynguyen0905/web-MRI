package com.vrris.pacs.service;

import com.vrris.pacs.dto.request.ClientLogRequest;

/**
 * Ghi lỗi báo từ trình duyệt ra file log server để đọc lại sau.
 *
 * KHÔNG phải audit_log nghiệp vụ — xem `ClientLogRequest`.
 */
public interface ClientLogService {

    void record(ClientLogRequest request);
}
