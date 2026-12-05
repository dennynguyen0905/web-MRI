package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;

import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * Một bệnh nhân.
 *
 * Tuổi và cờ tuổi gần đúng do service tính rồi dựng lại record này, không do mapper sinh: logic
 * nghiệp vụ nằm ở service và rule.
 */
public record PatientResponse(
        Long id,
        String patientCode,
        String hisPatientId,
        String fullName,
        LocalDate dateOfBirth,
        DobPrecision dobPrecision,
        Integer age,
        Boolean ageApproximate,
        Gender gender,
        String socialInsuranceNo,
        String phone,
        String address,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
}
