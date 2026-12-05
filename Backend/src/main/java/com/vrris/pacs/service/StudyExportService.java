package com.vrris.pacs.service;

import com.vrris.pacs.dto.response.ExportDocumentResponse;

/** Xuất danh sách ca chụp trên worklist ra file CSV. */
public interface StudyExportService {

    /**
     * Dựng file CSV UTF-8 kèm BOM và ghi audit_log hành động EXPORT.
     *
     * patient_id trong audit chỉ được gán khi danh sách xuất thuộc đúng một bệnh nhân, NULL nếu nhiều.
     * Bộ lọc khớp quá nhiều dòng: ném ApiException (EXPORT_TOO_MANY_ROWS, 422) thay vì cắt bớt âm thầm.
     */
    ExportDocumentResponse exportCsv(Long orderId, String status, Long deviceId,
                                     String q, String patientCode, String fullName, String sort);
}
