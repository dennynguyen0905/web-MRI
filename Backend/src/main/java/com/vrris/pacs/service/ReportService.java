package com.vrris.pacs.service;

import com.vrris.pacs.dto.request.ReportWriteRequest;
import com.vrris.pacs.dto.response.ReportResponse;

import java.util.List;

/**
 * Báo cáo kết quả của một ca chụp: kỹ thuật, mô tả, chẩn đoán, kết luận, khuyến nghị.
 *
 * Mỗi ca có nhiều phiên bản; "hiện hành" là phiên bản có số version lớn nhất. Việc tạo phiên bản MỚI
 * thuộc về luồng chuyển trạng thái (T3 mở đọc, T9 mở lại ca đã duyệt), KHÔNG làm ở đây —
 * updateCurrent() chỉ sửa nội dung của bản hiện hành khi bản đó còn được phép sửa.
 */
public interface ReportService {

    /** Mọi phiên bản báo cáo của một ca chụp. Không tìm thấy ca: 404 STUDY_NOT_FOUND. */
    List<ReportResponse> listVersions(Long studyId);

    /**
     * Bản báo cáo hiện hành (version lớn nhất).
     *
     * Không tìm thấy ca: 404 STUDY_NOT_FOUND. Ca chưa có báo cáo nào: 404 REPORT_NOT_FOUND.
     */
    ReportResponse getCurrent(Long studyId);

    /**
     * Lưu nháp bản báo cáo hiện hành. Không bắt buộc điền đủ cả năm trường — đó là điều kiện của bước
     * chốt đọc, không phải của lưu nháp.
     *
     * Chỉ cho phép khi ca đang READING, người gọi chính là người đang giữ ca, và bản hiện hành còn
     * được phép sửa. Không tìm thấy ca: 404 STUDY_NOT_FOUND. Ca chưa có báo cáo: 404 REPORT_NOT_FOUND.
     * Không phải người đang giữ ca: 403 REPORT_NOT_HOLDER. Ca không ở READING: 409 STUDY_NOT_READING.
     * Bản hiện hành đã FINAL hoặc APPROVED: 409 REPORT_NOT_DRAFT.
     */
    ReportResponse updateCurrent(Long studyId, ReportWriteRequest request);
}
