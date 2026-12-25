package com.vrris.pacs.service;

import com.vrris.pacs.dto.request.ImageUploadFile;
import com.vrris.pacs.dto.response.StudyImageUploadResponse;

import java.util.List;

/** Đường phụ tải ảnh DICOM lên PACS từ giao diện RIS (doc/07 mục 5.3). */
public interface StudyImageService {

    /**
     * Đẩy các file DICOM (hoặc .zip chứa DICOM) của một ca chụp sang PACS, rồi gắn study_instance_uid
     * PACS ghi nhận vào ca. KHÔNG tự chuyển trạng thái ca: T2 vẫn là bước người dùng bấm.
     *
     * Đối chiếu tag định danh của từng study ở PACS với ca chụp (AccessionNumber, PatientID,
     * StudyInstanceUID): study nào lệch thì KHÔNG gắn vào ca, ghi một dòng identity_conflict (PENDING,
     * source MANUAL) và liệt kê file của study đó trong rejected. Ảnh đã nằm ở PACS (PACS là nơi giữ ảnh,
     * RIS không xóa thay), nhưng ca chụp không trỏ tới nó.
     *
     * Lỗi: ca không tồn tại 404 STUDY_NOT_FOUND; ca đã hủy 409 STUDY_CANCELLED; không có file DICOM hợp
     * lệ nào 422 NO_VALID_DICOM; UID đã gán cho ca khác 409 STUDY_INSTANCE_UID_DUPLICATE; không gọi được
     * PACS 502 PACS_UNAVAILABLE.
     *
     * @param expectedStudyInstanceUid UID trình duyệt đọc được từ header file, chỉ để đối chiếu; UID chính
     *                                 thức luôn là của PACS. Có thể null.
     */
    StudyImageUploadResponse upload(Long studyId, List<ImageUploadFile> files, String expectedStudyInstanceUid);
}
