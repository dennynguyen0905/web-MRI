package com.vrris.pacs.service;

import com.vrris.pacs.dto.response.PrintDocumentResponse;
import com.vrris.pacs.enums.PrintSection;

import java.util.List;

/**
 * In phiếu kết quả của MỘT bệnh nhân, mỗi phần in là một file PDF riêng.
 *
 * Đây là bản tối thiểu: phần FUNCTIONAL (tên dịch vụ + nội dung báo cáo) là dữ liệu thật của RIS;
 * các phần còn lại đọc từ clinical_snapshot, hoặc vẫn tạo file nhưng ghi rõ là chưa có dữ liệu.
 */
public interface PrintService {

    /**
     * Dựng một file PDF cho MỘT phần in; cần nhiều phần thì gọi nhiều lần.
     *
     * Ghi audit_log hành động PRINT kèm patient_id. Ca chụp không thuộc bệnh nhân trong đường dẫn:
     * 400 STUDY_PATIENT_MISMATCH. Phần FUNCTIONAL khi báo cáo hiện hành chưa APPROVED: 422
     * PRINT_REPORT_NOT_APPROVED, không tạo file và không ghi audit.
     */
    PrintDocumentResponse render(Long patientId, Long studyId, PrintSection section);

    /**
     * Chỉ ghi audit_log hành động PRINT, không trả file — dùng khi người dùng in bằng hộp thoại của
     * trình duyệt. Dữ liệu vẫn rời khỏi hệ thống nên vẫn phải ghi log. Điều kiện in giống hệt
     * {@link #render}: có FUNCTIONAL mà báo cáo chưa duyệt thì từ chối cả lần in.
     */
    void recordPrintEvent(Long patientId, Long studyId, List<PrintSection> sections);
}
