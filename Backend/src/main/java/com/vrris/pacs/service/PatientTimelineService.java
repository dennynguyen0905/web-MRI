package com.vrris.pacs.service;

import com.vrris.pacs.dto.response.PatientTimelineResponse;

/** Hồ sơ / lịch sử khám của một bệnh nhân: thông tin bệnh nhân kèm mọi chỉ định, ca chụp, báo cáo, lâm sàng. */
public interface PatientTimelineService {

    /**
     * Dòng thời gian của bệnh nhân, chỉ định MỚI NHẤT TRƯỚC. Không tìm thấy bệnh nhân:
     * ApiException (PATIENT_NOT_FOUND, 404). Bệnh nhân chưa có chỉ định nào: encounters rỗng.
     *
     * Quy tắc D34: người gọi là CLINICIAN mà chỉ định không do họ chỉ định thì vẫn thấy phần đầu chỉ định, ca chụp
     * và báo cáo, nhưng dữ liệu lâm sàng bị giấu (clinical null, clinical_restricted true) — không trả 403.
     *
     * Ghi audit_log READ/PATIENT kèm patient_id.
     */
    PatientTimelineResponse getTimeline(Long patientId);
}
