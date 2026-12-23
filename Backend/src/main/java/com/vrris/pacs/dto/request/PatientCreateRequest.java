package com.vrris.pacs.dto.request;

import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;

/**
 * Body tạo bệnh nhân. Không nhận tuổi (tính từ ngày sinh); trùng mã bệnh nhân bị chặn ở service.
 *
 * {@code patientCode} là TÙY CHỌN: để trống thì service tự cấp mã theo thứ tự bệnh nhân trong ngày
 * ({@code rule.PatientCodeGenerator}). Chỉ gửi mã khi cần nhập lại hồ sơ đã có mã sẵn từ HIS.
 *
 * Giới tính chỉ nhận M/F và mã BHXH bắt buộc ({@code rule.PatientIdentityRule}).
 */
public record PatientCreateRequest(
        String patientCode,
        @NotBlank String fullName,
        LocalDate dateOfBirth,
        @NotNull DobPrecision dobPrecision,
        @NotNull Gender gender,
        @NotBlank String socialInsuranceNo,
        String phone,
        String address
) {
}
