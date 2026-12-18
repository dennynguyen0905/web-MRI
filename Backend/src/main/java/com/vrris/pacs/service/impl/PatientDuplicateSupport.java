package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.rule.PatientDuplicateRule;
import org.springframework.http.HttpStatus;

import java.time.LocalDate;

/**
 * Chặn nghi trùng người theo số điện thoại, dùng chung cho MỌI đường ghi bệnh nhân
 * (tạo/sửa bệnh nhân, áp giá trị khi xử lý lệch dữ liệu HIS) để không đường nào lọt.
 *
 * Quy tắc nằm ở {@link PatientDuplicateRule}: chỉ chặn khi trùng số điện thoại VÀ họ tên VÀ ngày sinh.
 * Chỉ trùng số điện thoại thì cho qua (người trong gia đình dùng chung một số) — màn hình tiếp nhận
 * cảnh báo mềm qua {@code GET /patients?phone=}.
 */
final class PatientDuplicateSupport {

    static final String ERROR_CODE = "PATIENT_SUSPECTED_DUPLICATE_PHONE";

    private PatientDuplicateSupport() {
    }

    /**
     * Ném 409 nếu đã có bệnh nhân KHÁC cùng số điện thoại, họ tên và ngày sinh.
     *
     * @param excludePatientId hồ sơ đang được sửa (loại khỏi so sánh); null khi tạo mới
     */
    static void rejectSuspectedDuplicate(PatientDao patientDao, String phone, String fullName,
                                         LocalDate dateOfBirth, Long excludePatientId) {
        String normalized = PatientDuplicateRule.normalizePhone(phone);
        if (normalized == null || dateOfBirth == null || fullName == null || fullName.isBlank()) {
            return;
        }
        patientDao.findByPhone(normalized).stream()
                .filter(existing -> excludePatientId == null || !existing.getId().equals(excludePatientId))
                .filter(existing -> PatientDuplicateRule.isSamePerson(
                        fullName, dateOfBirth, existing.getFullName(), existing.getDateOfBirth()))
                .findFirst()
                .ifPresent(existing -> {
                    throw new ApiException(HttpStatus.CONFLICT, ERROR_CODE,
                            "So dien thoai, ho ten va ngay sinh trung voi benh nhan khac (ma "
                                    + existing.getPatientCode() + ") - nghi trung nguoi");
                });
    }
}
