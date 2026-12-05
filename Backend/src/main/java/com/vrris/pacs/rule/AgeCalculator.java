package com.vrris.pacs.rule;

import com.vrris.pacs.enums.DobPrecision;

import java.time.LocalDate;
import java.time.Period;
import java.util.Objects;

/**
 * Tính tuổi từ ngày sinh. Hệ thống không lưu cột tuổi, để không bao giờ hiển thị "Tuổi 0" vì thiếu dữ liệu.
 *
 * Khi chỉ biết năm sinh, ngày sinh được lưu là YYYY-01-01 nên tuổi chỉ là XẤP XỈ (không biết đã qua
 * sinh nhật hay chưa) và API trả thêm cờ age_approximate. Áp dụng cùng quy tắc xấp xỉ khi chỉ biết
 * năm và tháng, vì ngày trong tháng vẫn không biết. Trường hợp này CHƯA được nhóm xác nhận riêng.
 */
public final class AgeCalculator {

    private AgeCalculator() {
    }

    /** approximate = true khi ngày sinh không chính xác tới ngày. */
    public record Result(int years, boolean approximate) {

        public String format() {
            return approximate ? "~" + years : String.valueOf(years);
        }
    }

    public static Result calculate(LocalDate dateOfBirth, DobPrecision precision, LocalDate asOf) {
        Objects.requireNonNull(dateOfBirth, "dateOfBirth");
        Objects.requireNonNull(precision, "precision");
        Objects.requireNonNull(asOf, "asOf");
        if (asOf.isBefore(dateOfBirth)) {
            throw new IllegalArgumentException("asOf khong duoc truoc dateOfBirth");
        }
        int years = Period.between(dateOfBirth, asOf).getYears();
        boolean approximate = precision != DobPrecision.DAY;
        return new Result(years, approximate);
    }
}
