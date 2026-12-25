package com.vrris.pacs.rule;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

/**
 * Đổi thời điểm sang giờ Việt Nam để in ra giấy.
 *
 * Database lưu giờ UTC (doc/02-erd.md mục 4.7). Hibernate đọc cột DATETIME theo UTC rồi trả LocalDateTime ở
 * MÚI GIỜ CỦA JVM: máy dev ở Việt Nam ra giờ Việt Nam, container chạy TZ=UTC ra giờ UTC. Vì vậy không được in
 * thẳng LocalDateTime của entity, phải quy về một thời điểm tuyệt đối trước rồi mới đổi sang giờ Việt Nam.
 */
public final class HospitalTime {

    public static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
    private static final DateTimeFormatter SIGN_DATE = DateTimeFormatter.ofPattern("'Ngày' dd 'tháng' MM 'năm' yyyy");

    private HospitalTime() {
    }

    /** Thời điểm tuyệt đối của một LocalDateTime đọc từ entity (đang ở múi giờ của JVM). */
    public static Instant toInstant(LocalDateTime entityValue) {
        return entityValue == null ? null : entityValue.atZone(ZoneId.systemDefault()).toInstant();
    }

    /** Ngày theo lịch Việt Nam, dùng để tính tuổi và đặt tên file. */
    public static LocalDate dateOf(Instant instant) {
        return LocalDate.ofInstant(instant, ZONE);
    }

    /** Ví dụ: 31/10/2026 08:10; null khi không có giá trị. */
    public static String stamp(Instant instant) {
        return instant == null ? null : STAMP.format(instant.atZone(ZONE));
    }

    /** Dòng ngày ở khối ký, ví dụ: Ngày 25 tháng 12 năm 2026. */
    public static String signDate(Instant instant) {
        return SIGN_DATE.format(instant.atZone(ZONE));
    }
}
