package com.vrris.pacs.rest;

import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import java.nio.charset.StandardCharsets;

/**
 * Hằng số phân quyền và tiện ích dùng chung cho tầng controller.
 *
 * Gom một chỗ để mỗi endpoint chỉ trỏ tới một hằng, không viết lại biểu thức quyền ở từng method.
 */
final class RestSupport {

    static final String READ_ROLES =
            "hasAnyAuthority('ROLE_ADMIN','ROLE_CLINICIAN','ROLE_TECHNICIAN','ROLE_RADIOLOGIST','ROLE_APPROVER')";
    /** Tạo/sửa bệnh nhân, chỉ định, ca chụp: nhập liệu nghiệp vụ, ADMIN không làm (gỡ 2026-12-11, D15 mở rộng). */
    static final String WRITE_ORDER_ROLES =
            "hasAnyAuthority('ROLE_CLINICIAN','ROLE_TECHNICIAN')";
    /** Quyền xếp và trả giường: chỉ bác sĩ lâm sàng và quản trị. */
    static final String BED_ROLES =
            "hasAnyAuthority('ROLE_ADMIN','ROLE_CLINICIAN')";
    /** Sửa thông tin lâm sàng: chỉ bác sĩ lâm sàng (ca của mình, kiểm ở service — D34). ADMIN không sửa (2026-12-11). */
    static final String CLINICAL_WRITE_ROLES =
            "hasAuthority('ROLE_CLINICIAN')";
    static final String TECH_OR_ADMIN_ROLES =
            "hasAnyAuthority('ROLE_ADMIN','ROLE_TECHNICIAN')";
    /** Tải ảnh DICOM lên PACS qua RIS: chỉ KTV (ADMIN không nhập dữ liệu nghiệp vụ, 2026-12-11). */
    static final String TECHNICIAN_ROLE =
            "hasAuthority('ROLE_TECHNICIAN')";
    static final String TRANSITION_ROLES =
            "hasAnyAuthority('ROLE_ADMIN','ROLE_TECHNICIAN','ROLE_RADIOLOGIST','ROLE_APPROVER')";
    static final String RADIOLOGIST_ROLE =
            "hasAuthority('ROLE_RADIOLOGIST')";
    static final String ADMIN_ROLE =
            "hasAuthority('ROLE_ADMIN')";

    private RestSupport() {
    }

    static ResponseEntity<Resource> attachment(String fileName, String mediaType, byte[] content) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentDisposition(ContentDisposition.attachment()
                .filename(fileName, StandardCharsets.UTF_8)
                .build());
        return ResponseEntity.ok()
                .headers(headers)
                .contentType(MediaType.parseMediaType(mediaType))
                .contentLength(content.length)
                .body(new ByteArrayResource(content));
    }
}
