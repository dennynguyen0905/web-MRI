package com.vrris.pacs.dto.request;

import com.vrris.pacs.enums.PatientClass;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Body tạo chỉ định nhập tay, kèm ít nhất một ca chụp.
 *
 * Không có mã phiếu: order_code do server sinh.
 *
 * {@code visitCode} (mã LSVV) là TÙY CHỌN: để trống thì service dùng lại mã lần khám trong ngày của
 * chính bệnh nhân đó, hoặc cấp mã mới theo thứ tự trong ngày ({@code rule.VisitCodeGenerator}).
 * Chỉ gửi mã khi nhận chỉ định từ HIS, hoặc khi thêm chỉ định vào đúng một lần khám đang mở.
 */
public record ImagingOrderCreateRequest(
        @NotNull Long patientId,
        String visitCode,
        @NotNull Long orderingDepartmentId,
        @NotBlank String orderingDoctorName,
        @NotNull PatientClass patientClass,
        String room,
        String bed,
        String clinicalDiagnosis,
        LocalDateTime orderedAt,
        @NotEmpty @Valid List<StudyCreateRequest> studies
) {
}
