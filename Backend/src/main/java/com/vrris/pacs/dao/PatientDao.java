package com.vrris.pacs.dao;

import com.vrris.pacs.model.Patient;

import java.util.List;
import java.util.Optional;

public interface PatientDao extends BaseDao<Patient, Long> {

    Optional<Patient> findByPatientCode(String patientCode);

    /** Dùng để phát hiện nghi trùng người khi số BHXH đã khớp một bệnh nhân khác. */
    Optional<Patient> findBySocialInsuranceNo(String socialInsuranceNo);

    /**
     * Mọi bệnh nhân đang dùng số điện thoại này. Tham số là số ĐÃ chuẩn hóa
     * ({@code rule.PatientDuplicateRule.normalizePhone}); so khớp bỏ qua khoảng trắng, dấu chấm, gạch,
     * ngoặc và các dạng đầu số 0 / +84 / 84 của dữ liệu đã lưu.
     */
    List<Patient> findByPhone(String normalizedPhone);

    SearchResult search(SearchCriteria criteria);

    /**
     * Điều kiện tìm bệnh nhân.
     *
     * q: tìm tự do trên mã bệnh nhân, họ tên và số BHXH. patientCode và fullName lọc riêng từng trường,
     * kết hợp AND với q nếu cùng có. phone là số ĐÃ chuẩn hóa, so khớp nguyên số (không khớp một phần).
     * sortField là tên field CỦA ENTITY, ví dụ "fullName" chứ không phải
     * "full_name"; tầng service đã kiểm tra và đổi tên trước khi gọi xuống đây.
     */
    record SearchCriteria(String q, String patientCode, String fullName, String phone,
                           int page, int pageSize, String sortField, boolean ascending) {
    }

    record SearchResult(List<Patient> items, long total) {
    }
}
