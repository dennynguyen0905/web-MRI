package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.DailySequenceDao;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.rule.DailyCode;
import org.springframework.http.HttpStatus;

import java.time.LocalDate;
import java.util.function.Predicate;

/** Cấp mã theo thứ tự trong ngày, dùng chung cho accession_number, order_code, visit_code và patient_code. */
final class DailyCodeSupport {

    private DailyCodeSupport() {
    }

    /**
     * Cấp mã kế tiếp của ngày; phải gọi trong transaction đang mở.
     *
     * Số thứ tự lấy nguyên tử từ bảng daily_sequence. Mã đã bị dùng (dữ liệu seed, nhập tay hoặc từ HIS) thì bỏ
     * qua và lấy số tiếp theo, thay vì để ràng buộc UNIQUE vỡ thành lỗi 500 hoặc gộp nhầm hai lần khám vào một mã
     * (visit_code không có UNIQUE). Hết số trong ngày thì trả 409 với mã lỗi exhaustedCode.
     */
    static String next(DailySequenceDao dailySequenceDao, DailyCode code, LocalDate date, Predicate<String> isUsed,
                       String exhaustedCode, String label) {
        String key = code.sequenceKey(date);
        while (true) {
            int sequence = dailySequenceDao.next(key);
            if (sequence > code.maxPerDay()) {
                throw new ApiException(HttpStatus.CONFLICT, exhaustedCode,
                        "Da het so " + label + " trong ngay " + date + " (toi da " + code.maxPerDay() + ")");
            }
            String candidate = code.format(date, sequence);
            if (!isUsed.test(candidate)) {
                return candidate;
            }
        }
    }
}
