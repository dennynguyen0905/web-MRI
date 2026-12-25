package com.vrris.pacs.integration.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.integration.NeuroViewGateway;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

/**
 * Gọi {@code GET /api/ai-san-sang} của NeuroView (neuroview/desktop/chay_thu_web.py).
 *
 * Địa chỉ chỉ lấy từ cấu hình máy chủ, KHÔNG nhận từ request: nhận địa chỉ từ trình duyệt là cho người dùng
 * bắt backend gọi tới máy bất kỳ trong mạng nội bộ (SSRF).
 */
@Component
public class HttpNeuroViewGateway implements NeuroViewGateway {

    private static final Logger log = LoggerFactory.getLogger(HttpNeuroViewGateway.class);

    // Lần hỏi đầu NeuroView phải nạp torch để đọc tên GPU, mất vài giây.
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(15);

    private final HttpClient client = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofSeconds(3))
            .build();
    private final ObjectMapper json = new ObjectMapper();
    private final URI statusUri;

    public HttpNeuroViewGateway(@Value("${app.neuroview.base-url:http://127.0.0.1:8899}") String baseUrl) {
        String base = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        this.statusUri = URI.create(base + "/api/ai-san-sang");
    }

    @Override
    public Status fetchStatus() {
        HttpRequest request = HttpRequest.newBuilder(statusUri).timeout(REQUEST_TIMEOUT).GET().build();
        try {
            HttpResponse<String> response = client.send(request, BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() != 200) {
                throw unavailable("dịch vụ trả mã " + response.statusCode());
            }
            JsonNode body = json.readTree(response.body());
            if (!body.path("sanSang").isBoolean()) {
                throw unavailable("dịch vụ trả dữ liệu không đúng dạng");
            }
            return new Status(
                    body.path("sanSang").booleanValue(),
                    text(body, "dangChay"),
                    text(body, "thietBi"),
                    text(body, "tenThietBi"),
                    body.path("vramGb").isNumber() ? body.path("vramGb").doubleValue() : null);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw unavailable("lời gọi bị ngắt");
        } catch (IOException ex) {
            log.warn("Không gọi được NeuroView: {}", ex.toString());
            throw unavailable("dịch vụ chưa chạy hoặc không trả lời");
        }
    }

    private static String text(JsonNode node, String field) {
        String value = node.path(field).asText("").trim();
        return value.isEmpty() || node.path(field).isNull() ? null : value;
    }

    private static ApiException unavailable(String detail) {
        return new ApiException(HttpStatus.BAD_GATEWAY, "NEUROVIEW_UNAVAILABLE",
                "Không kết nối được NeuroView: " + detail);
    }
}
