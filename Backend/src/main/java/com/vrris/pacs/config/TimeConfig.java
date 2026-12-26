package com.vrris.pacs.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;

/**
 * Đồng hồ dùng chung cho tầng service.
 *
 * Vì sao không gọi thẳng LocalDateTime.now(): mốc thời gian là ĐẦU VÀO của nghiệp vụ — hạn đọc phim,
 * tuổi bệnh nhân, tên file phiếu in theo ngày. Gọi now() trực tiếp trong service thì test không thể
 * đặt "hôm nay là ngày X" mà không đổi giờ hệ thống; tiêm Clock thì test thay bằng một đồng hồ cố định.
 *
 * Hai cột created_at và updated_at KHÔNG dùng đồng hồ này: entity tự điền qua @PrePersist và
 * @PreUpdate, vì entity không phải bean Spring (ngoại lệ: AdminUserServiceImpl đặt created_at của app_user
 * bằng đồng hồ này).
 */
@Configuration
public class TimeConfig {

    @Bean
    public Clock clock() {
        return Clock.systemDefaultZone();
    }
}
