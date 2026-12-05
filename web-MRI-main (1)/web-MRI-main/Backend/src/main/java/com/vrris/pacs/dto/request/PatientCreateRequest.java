package com.vrris.pacs.dto.request;

import com.vrris.pacs.enu.DobPrecision;
import com.vrris.pacs.enu.Gender;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import java.time.LocalDate;

/**
 * Khop schema "PatientCreate" trong doc/api/openapi.yaml: khong co "age".
 *
 * Tu 2026-12-05 KHONG co "patient_code": ma benh nhan do he thong tu cap theo thu tu trong ngay
 * (service.impl.PatientServiceImpl + rule.PatientCodeGenerator). Client cu con gui "patient_code"
 * thi Jackson bo qua (khong FAIL_ON_UNKNOWN_PROPERTIES).
 *
 * Truong bat buoc khi tiep nhan: ho ten, gioi tinh, so dien thoai.
 */
public record PatientCreateRequest(
        @NotBlank String fullName,
        LocalDate dateOfBirth,
        @NotNull DobPrecision dobPrecision,
        @NotNull Gender gender,
        String socialInsuranceNo,
        @NotBlank
        @Pattern(regexp = "^0\\d{9,10}$", message = "so dien thoai phai gom 10-11 chu so, bat dau bang 0")
        String phone,
        String address
) {
}
