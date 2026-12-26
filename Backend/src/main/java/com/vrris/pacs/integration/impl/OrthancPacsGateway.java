package com.vrris.pacs.integration.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.integration.PacsGateway;
import com.vrris.pacs.integration.PacsRejectedException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;

/**
 * Cài đặt {@link PacsGateway} qua REST của Orthanc: {@code POST /instances} (body là file DICOM thô),
 * {@code GET /studies/{id}} và {@code POST /tools/find}.
 *
 * Chọn REST thay vì STOW-RS vì Orthanc trả ngay id study/series và tag định danh, nên backend không cần
 * thư viện DICOM riêng để đọc header (doc/07 mục 5.3, câu P-19). Orthanc là bên đọc và kiểm file.
 *
 * Dùng ObjectMapper riêng và đọc JsonNode: payload của Orthanc viết PascalCase, không đi theo quy ước
 * snake_case của API RIS.
 */
@Component
public class OrthancPacsGateway implements PacsGateway {

    private static final Logger log = LoggerFactory.getLogger(OrthancPacsGateway.class);

    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();
    private final ObjectMapper json = new ObjectMapper();
    private final String baseUrl;
    private final String authorization;
    private final Duration requestTimeout;

    public OrthancPacsGateway(
            @Value("${app.pacs.base-url:http://localhost:8042}") String baseUrl,
            @Value("${app.pacs.username:}") String username,
            @Value("${app.pacs.password:}") String password,
            @Value("${app.pacs.request-timeout-seconds:600}") long requestTimeoutSeconds) {
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        this.authorization = username.isBlank() ? null
                : "Basic " + Base64.getEncoder().encodeToString((username + ":" + password).getBytes(StandardCharsets.UTF_8));
        this.requestTimeout = Duration.ofSeconds(requestTimeoutSeconds);
    }

    @Override
    public StoredInstance storeInstance(InputStream dicom, long length) {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(baseUrl + "/instances"))
                .timeout(requestTimeout)
                .header("Content-Type", "application/dicom")
                .POST(BodyPublishers.fromPublisher(BodyPublishers.ofInputStream(() -> dicom), length));
        HttpResponse<String> response = send(request, "POST /instances");

        int status = response.statusCode();
        if (status == 400 || status == 415) {
            // Orthanc trả 400 khi không đọc được file như DICOM.
            throw new PacsRejectedException("Không phải file DICOM hợp lệ (PACS từ chối)");
        }
        if (status != 200) {
            throw unavailable("POST /instances trả " + status);
        }
        JsonNode body = parse(response.body());
        String studyId = text(body, "ParentStudy");
        if (studyId == null) {
            throw unavailable("POST /instances không trả ParentStudy");
        }
        return new StoredInstance(studyId, text(body, "ParentSeries"), "AlreadyStored".equals(text(body, "Status")));
    }

    @Override
    public StudyIdentity getStudyIdentity(String pacsStudyId) {
        String path = "/studies/" + URLEncoder.encode(pacsStudyId, StandardCharsets.UTF_8);
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(baseUrl + path))
                .timeout(Duration.ofSeconds(30))
                .GET();
        HttpResponse<String> response = send(request, "GET " + path);
        if (response.statusCode() != 200) {
            throw unavailable("GET " + path + " trả " + response.statusCode());
        }
        JsonNode body = parse(response.body());
        return new StudyIdentity(
                text(body.path("MainDicomTags"), "StudyInstanceUID"),
                text(body.path("MainDicomTags"), "AccessionNumber"),
                text(body.path("PatientMainDicomTags"), "PatientID"));
    }

    @Override
    public Boolean studyExists(String studyInstanceUid) {
        if (studyInstanceUid == null || studyInstanceUid.isBlank()) {
            return Boolean.FALSE;
        }
        try {
            String body = json.writeValueAsString(java.util.Map.of(
                    "Level", "Study", "Limit", 1, "Query", java.util.Map.of("StudyInstanceUID", studyInstanceUid)));
            HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(baseUrl + "/tools/find"))
                    .timeout(Duration.ofSeconds(3))
                    .header("Content-Type", "application/json")
                    .POST(BodyPublishers.ofString(body, StandardCharsets.UTF_8));
            HttpResponse<String> response = send(request, "POST /tools/find");
            if (response.statusCode() != 200) {
                return null;
            }
            return json.readTree(response.body()).size() > 0;
        } catch (ApiException | IOException ex) {
            return null;
        }
    }

    private HttpResponse<String> send(HttpRequest.Builder request, String what) {
        if (authorization != null) {
            request.header("Authorization", authorization);
        }
        try {
            return client.send(request.build(), BodyHandlers.ofString(StandardCharsets.UTF_8));
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw unavailable(what + " bị ngắt");
        } catch (IOException ex) {
            log.warn("Không gọi được PACS ({}): {}", what, ex.toString());
            throw unavailable(what + " lỗi kết nối");
        }
    }

    private JsonNode parse(String body) {
        try {
            return json.readTree(body);
        } catch (IOException ex) {
            throw unavailable("PACS trả dữ liệu không đọc được");
        }
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        if (value.isMissingNode() || value.isNull()) {
            return null;
        }
        String s = value.asText().trim();
        return s.isEmpty() ? null : s;
    }

    private static ApiException unavailable(String detail) {
        return new ApiException(HttpStatus.BAD_GATEWAY, "PACS_UNAVAILABLE",
                "Khong ket noi duoc PACS (Orthanc): " + detail);
    }
}
