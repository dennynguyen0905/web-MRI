package com.vrris.pacs.service;

import com.vrris.pacs.dto.request.ListExportEventRequest;
import com.vrris.pacs.dto.request.PatientCreateRequest;
import com.vrris.pacs.dto.request.PatientUpdateRequest;
import com.vrris.pacs.dto.response.ExportDocumentResponse;
import com.vrris.pacs.dto.response.PatientPageResponse;
import com.vrris.pacs.dto.response.PatientResponse;

/** Tra cứu, tạo, sửa và xuất danh sách bệnh nhân. */
public interface PatientService {

    /**
     * Tra cứu bệnh nhân, có phân trang và sắp xếp. Kết quả kèm tuổi tính từ ngày sinh.
     *
     * q, patientCode, fullName: null nghĩa là không lọc theo điều kiện đó. page, pageSize, sort:
     * null thì dùng giá trị mặc định. sort phải theo dạng "field,asc|desc" và field phải nằm trong
     * danh sách cho phép, nếu không thì ném ApiException (VALIDATION_ERROR, 400).
     */
    PatientPageResponse search(String q, String patientCode, String fullName, String phone,
                                Integer page, Integer pageSize, String sort);

    /** Chi tiết một bệnh nhân, kèm tuổi. Không tìm thấy: ApiException (PATIENT_NOT_FOUND, 404). */
    PatientResponse getById(Long id);

    /**
     * Tạo bệnh nhân mới.
     *
     * Trùng patient_code: ApiException (PATIENT_DUPLICATE_CODE, 409). Số BHXH đã gắn với bệnh nhân khác:
     * ApiException (PATIENT_SUSPECTED_DUPLICATE, 409) — dấu hiệu nghi trùng người. Trùng cả số điện thoại,
     * họ tên và ngày sinh với bệnh nhân khác: 409 PATIENT_SUSPECTED_DUPLICATE_PHONE (chỉ trùng số điện
     * thoại thì cho tạo, xem {@code rule.PatientDuplicateRule}).
     */
    PatientResponse create(PatientCreateRequest request);

    /**
     * Sửa thông tin bệnh nhân; trường null trong request được bỏ qua.
     *
     * Không tìm thấy: 404 PATIENT_NOT_FOUND. Đổi số BHXH sang giá trị đã gắn bệnh nhân khác:
     * 409 PATIENT_SUSPECTED_DUPLICATE (cùng quy tắc với create); đổi số điện thoại, họ tên hoặc ngày sinh
     * thành bộ ba trùng bệnh nhân khác: 409 PATIENT_SUSPECTED_DUPLICATE_PHONE. CLINICIAN sửa các trường định danh
     * (họ tên, ngày sinh, giới tính, số BHXH): 403.
     */
    PatientResponse update(Long id, PatientUpdateRequest request);

    /**
     * Xuất danh sách bệnh nhân ra file CSV UTF-8 kèm BOM và ghi audit_log hành động EXPORT.
     *
     * patient_id trong audit chỉ được gán khi kết quả chỉ có một bệnh nhân, NULL nếu nhiều.
     * Bộ lọc khớp quá nhiều dòng: ném ApiException (EXPORT_TOO_MANY_ROWS, 422) thay vì cắt bớt âm thầm.
     */
    ExportDocumentResponse exportCsv(String q, String patientCode, String fullName, String sort);

    /** Ghi nhận một lần người dùng xuất hoặc in danh sách bằng trình duyệt (chỉ ghi audit, không trả file). */
    void recordExportEvent(ListExportEventRequest request);
}
