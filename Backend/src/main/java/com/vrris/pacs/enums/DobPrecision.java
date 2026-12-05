package com.vrris.pacs.enums;

/**
 * Ngày sinh được biết chính xác tới mức nào (cột patient.dob_precision).
 *
 * HIS tuyến dưới thường chỉ có năm sinh, nên phải lưu độ chính xác để tính tuổi đúng
 * (xem AgeCalculator) thay vì hiển thị một con số sai.
 */
public enum DobPrecision {
    DAY,
    MONTH,
    YEAR
}
