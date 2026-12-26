package com.vrris.pacs.support;

import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.MySQLContainer;

/**
 * Lớp gốc cho test chạy trên MySQL 8 thực qua Testcontainers (R-05 quyết định 4: không dùng H2).
 *
 * "Singleton container" pattern (https://java.testcontainers.org/test_framework_integration/junit_5/#singleton-containers):
 * KHÔNG dùng @Testcontainers/@Container - extension JUnit5 đó quản lý lifecycle THEO TỪNG TEST
 * CLASS (dù field là static), nên sẽ gọi stop() sau khi hết test của class đầu tiên rồi start()
 * lại (= container MỚI, port MỚI) cho class kế tiếp, dù các class dùng CHUNG field static này.
 * Tự gọi start() một lần trong static initializer; KHÔNG gọi stop() - container sống hết tiến
 * trình test, Testcontainers Ryuk dọn dẹp khi JVM kết thúc.
 */
@SpringBootTest
@AutoConfigureMockMvc
public abstract class AbstractIntegrationTest {

    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.0.36")
            .withDatabaseName("vr_ris_test")
            .withUsername("ris")
            .withPassword("ris_test_pw");

    static {
        MYSQL.start();
    }

    @DynamicPropertySource
    static void datasourceProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
        registry.add("spring.datasource.username", MYSQL::getUsername);
        registry.add("spring.datasource.password", MYSQL::getPassword);
    }
}
