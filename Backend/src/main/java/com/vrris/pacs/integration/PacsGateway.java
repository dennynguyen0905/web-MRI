package com.vrris.pacs.integration;

import java.io.InputStream;

/**
 * Cổng sang PACS (Orthanc). RIS KHÔNG lưu ảnh DICOM: mọi file đi qua đây rồi nằm ở PACS, RIS chỉ giữ
 * study_instance_uid (README mục 0, doc/07 mục 5.3).
 *
 * Tách interface khỏi bản cài đặt (luật ArchUnit L3: service không phụ thuộc integration.impl) để test
 * service không cần Orthanc thật.
 */
public interface PacsGateway {

    /**
     * Đẩy MỘT file DICOM sang PACS.
     *
     * @param dicom  nội dung file; gateway không đóng stream, người gọi tự đóng
     * @param length số byte của file (bắt buộc đúng, vì request gửi kèm Content-Length)
     * @throws PacsRejectedException PACS đọc file và từ chối (không phải DICOM hợp lệ)
     * @throws com.vrris.pacs.exception.ApiException 502 PACS_UNAVAILABLE khi không gọi được PACS
     */
    StoredInstance storeInstance(InputStream dicom, long length);

    /**
     * Các tag định danh của một study mà PACS đang giữ, dùng để đối chiếu với ca chụp trong RIS.
     *
     * @param pacsStudyId id nội bộ của study ở PACS, lấy từ {@link StoredInstance#pacsStudyId()}
     */
    StudyIdentity getStudyIdentity(String pacsStudyId);

    /**
     * PACS có đang giữ study với StudyInstanceUID này không (dùng để biết nút "Xem ảnh" có ảnh thật phía sau).
     * Không ném lỗi khi PACS không trả lời: tra cứu này chỉ để hiển thị, không được làm hỏng màn hình gọi nó.
     *
     * @return TRUE/FALSE nếu PACS trả lời; null nếu không hỏi được PACS (không biết)
     */
    Boolean studyExists(String studyInstanceUid);

    /**
     * Kết quả đẩy một file.
     *
     * pacsStudyId/pacsSeriesId là id NỘI BỘ của PACS (không phải UID DICOM), dùng để gom file theo
     * study/series và hỏi lại tag.
     */
    record StoredInstance(String pacsStudyId, String pacsSeriesId, boolean alreadyStored) {
    }

    /** Tag định danh DICOM của một study; mỗi giá trị có thể null nếu file không có tag đó. */
    record StudyIdentity(String studyInstanceUid, String accessionNumber, String patientId) {
    }
}
