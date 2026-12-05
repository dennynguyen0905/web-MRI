package com.vrris.pacs.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.swagger.v3.core.jackson.ModelResolver;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Cho springdoc dùng chung ObjectMapper của ứng dụng khi sinh schema.
 *
 * springdoc mặc định dùng ObjectMapper riêng và KHÔNG theo cấu hình đặt tên field của Spring, nên
 * nếu không có bean này thì Swagger UI hiện tên field dạng camelCase, sai so với JSON thực tế của API
 * (snake_case).
 */
@Configuration
public class OpenApiConfig {

    @Bean
    public ModelResolver modelResolver(ObjectMapper objectMapper) {
        return new ModelResolver(objectMapper);
    }
}
