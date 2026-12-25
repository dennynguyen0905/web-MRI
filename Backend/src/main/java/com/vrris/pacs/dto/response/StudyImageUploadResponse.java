package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.StudyStatus;

import java.util.List;

/**
 * Kết quả tải ảnh DICOM của một ca chụp lên PACS.
 *
 * instancesReceived/seriesReceived chỉ đếm ảnh ĐÃ GẮN vào ca chụp này. File lệch định danh so với ca
 * (đã vào PACS nhưng chưa gắn) và file PACS từ chối nằm trong rejected.
 */
public record StudyImageUploadResponse(
        Long studyId,
        String studyInstanceUid,
        int instancesReceived,
        int seriesReceived,
        List<RejectedFile> rejected,
        StudyStatus studyStatus
) {

    /** Một file không được gắn vào ca, kèm lý do để hiển thị cho người dùng. */
    public record RejectedFile(String filename, String reason) {
    }
}
