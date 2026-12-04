package com.vrris.pacs.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;

/**
 * Dong ho dung chung cho tang service.
 *
 * Vi sao khong goi thang LocalDateTime.now(): moc thoi gian la DAU VAO cua nghiep vu (han doc phim
 * due_at, tuoi benh nhan theo doc/01-scope.md muc 6 buoc 10, ten file phieu in theo ngay). Goi
 * now() truc tiep trong service.impl thi test khong the dat "hom nay la ngay X" ma khong doi gio he
 * thong - phai tiem Clock de test thay bang Clock.fixed(...).
 *
 * Cac cot ky thuat created_at/updated_at KHONG dung Clock nay: entity tu dien qua
 * {@code @PrePersist}/{@code @PreUpdate} (xem model.Study.onPersist) vi entity khong phai bean Spring.
 */
@Configuration
public class TimeConfig {

    @Bean
    public Clock clock() {
        return Clock.systemDefaultZone();
    }
}
