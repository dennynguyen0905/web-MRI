package com.vrris.pacs.rest;

import com.vrris.pacs.dto.request.ClientLogRequest;
import com.vrris.pacs.service.ClientLogService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Nhận lỗi báo từ trình duyệt (ví dụ chuyển NIfTI sang DICOM thất bại) và ghi ra file log server.
 *
 * Không giới hạn vai trò (`@PreAuthorize`) — ai đã đăng nhập cũng báo được lỗi của chính mình;
 * {@code SecurityConfig.anyRequest().authenticated()} đã bắt buộc có JWT hợp lệ. Actor lấy từ
 * SecurityContext trong {@code ClientLogServiceImpl}, không truyền qua tham số.
 */
@RestController
@RequestMapping("/client-logs")
@Tag(name = "client-logs", description = "Lỗi phía trình duyệt ghi lại để đọc sau (không phải audit_log nghiệp vụ)")
public class ClientLogController {

    private final ClientLogService clientLogService;

    public ClientLogController(ClientLogService clientLogService) {
        this.clientLogService = clientLogService;
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Ghi một lỗi phía trình duyệt ra file log server")
    @ApiResponse(responseCode = "204", description = "Đã ghi")
    public void record(@Valid @RequestBody ClientLogRequest request) {
        clientLogService.record(request);
    }
}
