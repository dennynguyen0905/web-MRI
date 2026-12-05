package com.vrris.pacs.dto.request;

import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;

import java.time.LocalDate;

/**
 * Body sửa bệnh nhân; trường không gửi thì giữ nguyên giá trị cũ. Không đổi được mã bệnh nhân.
 *
 * Đơn giản hóa CÓ CHỦ ĐÍCH: gửi null tường minh, ví dụ muốn xóa ngày sinh, cũng bị coi là "không
 * đổi", vì record thuần không phân biệt được "thiếu field" với "field bằng null" khi bind JSON.
 */
public record PatientUpdateRequest(
        String fullName,
        LocalDate dateOfBirth,
        DobPrecision dobPrecision,
        Gender gender,
        String socialInsuranceNo,
        String phone,
        String address
) {
}
