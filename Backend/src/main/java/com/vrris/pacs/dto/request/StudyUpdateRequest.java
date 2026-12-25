package com.vrris.pacs.dto.request;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;

/**
 * Body sửa ca chụp; trường null nghĩa là giữ nguyên.
 *
 * study_instance_uid là UID theo chuẩn DICOM: chỉ gồm chữ số và dấu chấm, tối đa 64 ký tự. Chuỗi rỗng
 * bị từ chối thay vì lưu vào CSDL — trước đây chuỗi rỗng thứ hai làm vỡ ràng buộc UNIQUE và trả 500.
 */
public record StudyUpdateRequest(
        Long serviceItemId,
        Long deviceId,
        LocalDateTime scheduledAt,
        LocalDateTime startedAt,
        LocalDateTime completedAt,
        @Size(max = 64, message = "study_instance_uid toi da 64 ky tu")
        // Viết không lặp nhóm (khác `^[0-9]+(\\.[0-9]+)*$`): bộ máy regex của Java đệ quy theo mỗi lần lặp
        // nhóm nên chuỗi dài có thể tràn stack (Sonar S5998). Ba điều kiện tương đương: bắt đầu bằng chữ
        // số, chỉ gồm chữ số và dấu chấm, không có hai dấu chấm liền nhau, không kết thúc bằng dấu chấm.
        @Pattern(regexp = "^(?!.*\\.\\.)[0-9][0-9.]*(?<!\\.)$",
                message = "study_instance_uid phai la DICOM UID (chi gom chu so va dau cham, vi du 1.2.840.10008.1)")
        String studyInstanceUid
) {
}
