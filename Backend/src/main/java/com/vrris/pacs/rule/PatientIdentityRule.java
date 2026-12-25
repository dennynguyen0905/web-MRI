package com.vrris.pacs.rule;

import com.vrris.pacs.enums.Gender;

/**
 * Ràng buộc trường định danh khi TẠO hoặc SỬA hồ sơ bệnh nhân (quyết định của nhóm, 2026-12-23):
 * <ul>
 *   <li>Giới tính chỉ nhận Nam ({@code M}) hoặc Nữ ({@code F}). Cột {@code patient.gender} vẫn giữ {@code O}/{@code U}
 *       để đọc được hồ sơ cũ, nhưng không ghi mới hai giá trị đó.</li>
 *   <li>Mã BHXH bắt buộc khi tạo, và không được xóa trắng khi sửa.</li>
 * </ul>
 * Java thuần (luật L5).
 */
public final class PatientIdentityRule {

    private PatientIdentityRule() {
    }

    /** Giới tính được phép ghi vào hồ sơ: chỉ Nam hoặc Nữ. */
    public static boolean isAcceptedGender(Gender gender) {
        return gender == Gender.M || gender == Gender.F;
    }

    /** Mã BHXH có nội dung (không null, không rỗng, không toàn khoảng trắng). */
    public static boolean hasSocialInsuranceNo(String socialInsuranceNo) {
        return socialInsuranceNo != null && !socialInsuranceNo.isBlank();
    }
}
