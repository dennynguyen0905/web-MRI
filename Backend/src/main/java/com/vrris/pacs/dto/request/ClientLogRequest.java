package com.vrris.pacs.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Lỗi phía trình duyệt (ví dụ chuyển NIfTI sang DICOM thất bại ở UploadImagesModal) muốn giữ lại
 * để đọc sau khi tab trình duyệt đã đóng.
 *
 * Đây KHÔNG phải audit_log nghiệp vụ (`doc/09-bao-mat-toan-ven-du-lieu.md`) — chỉ là log kỹ thuật
 * cho dev, ghi ra file (`ClientLogServiceImpl`), không vào DB, không gắn `patient_id`.
 */
public record ClientLogRequest(
        @NotBlank(message = "source khong duoc de trong")
        @Size(max = 100)
        String source,

        @NotBlank(message = "message khong duoc de trong")
        @Size(max = 2000)
        String message,

        @Size(max = 4000)
        String detail,

        @JsonProperty("study_id")
        Long studyId
) {
}
