package com.vrris.pacs.config;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.FileSystemResource;

import java.util.Properties;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * application.yml của test che file cùng tên của ứng dụng, nên test tích hợp không tự phát hiện được khi cấu hình
 * thật mất giới hạn chờ khóa. Test này đọc thẳng hai file và so với nhau.
 */
class LockWaitTimeoutConfigTest {

    private static final String KEY = "spring.datasource.hikari.connection-init-sql";

    @Test
    void cau_hinh_that_va_cau_hinh_test_cung_gioi_han_cho_khoa_5_giay() {
        assertThat(load("src/main/resources/application.yml").getProperty(KEY))
                .isEqualTo("SET SESSION innodb_lock_wait_timeout = 5")
                .isEqualTo(load("src/test/resources/application.yml").getProperty(KEY));
    }

    private static Properties load(String path) {
        YamlPropertiesFactoryBean yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new FileSystemResource(path));
        return yaml.getObject();
    }
}
