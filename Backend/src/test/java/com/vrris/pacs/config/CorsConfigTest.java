package com.vrris.pacs.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.cors.CorsConfiguration;

import static org.assertj.core.api.Assertions.assertThat;

class CorsConfigTest {

    @Test
    void cho_phep_local_docker_va_tailscale_va_chan_origin_la() {
        CorsConfig corsConfig = new CorsConfig(CorsConfig.DEFAULT_ALLOWED_ORIGIN_PATTERNS);
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/v1/auth/login");
        CorsConfiguration config = corsConfig.corsConfigurationSource().getCorsConfiguration(request);

        assertThat(config).isNotNull();
        assertThat(config.getAllowCredentials()).isTrue();
        assertThat(config.getAllowedMethods()).contains("GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS");

        assertThat(config.checkOrigin("http://localhost:5173")).isEqualTo("http://localhost:5173");
        assertThat(config.checkOrigin("http://localhost:8090")).isEqualTo("http://localhost:8090");
        assertThat(config.checkOrigin("http://127.0.0.1:5173")).isEqualTo("http://127.0.0.1:5173");
        assertThat(config.checkOrigin("http://127.0.0.1:8090")).isEqualTo("http://127.0.0.1:8090");
        assertThat(config.checkOrigin("http://100.122.20.94:5173")).isEqualTo("http://100.122.20.94:5173");
        assertThat(config.checkOrigin("http://100.122.20.94:8090")).isEqualTo("http://100.122.20.94:8090");
        assertThat(config.checkOrigin("http://1ada2000:5173")).isEqualTo("http://1ada2000:5173");
        assertThat(config.checkOrigin("https://1ada2000.tailnet.ts.net")).isEqualTo("https://1ada2000.tailnet.ts.net");
        assertThat(config.checkOrigin("https://evil.example.com")).isNull();
    }
}
