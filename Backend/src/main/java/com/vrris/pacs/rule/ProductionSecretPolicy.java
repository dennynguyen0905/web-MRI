package com.vrris.pacs.rule;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Kiểm tra cấu hình bí mật trước khi chạy ở môi trường production (profile "prod").
 *
 * Repo commit sẵn giá trị giả cho dev và cụm demo (application.yml, deploy/k8s/21-secret.yaml, doc/14
 * mục 6.1). Rủi ro thật là một bản deploy production quên ghi đè và lặng lẽ chạy bằng đúng chuỗi công
 * khai đó: ai đọc repo cũng ký được JWT ADMIN hợp lệ. Lớp này liệt kê mọi vi phạm để backend dừng ngay
 * lúc khởi động (config/ProductionConfigGuard), thay vì phát hiện sau khi đã lộ.
 *
 * Thuần Java (luật L5): không biết Spring, chỉ nhận chuỗi và trả danh sách lỗi.
 */
public final class ProductionSecretPolicy {

    /** HS256 cần khóa tối thiểu 256 bit; production đòi dài hơn mức tối thiểu của JwtService. */
    public static final int MIN_JWT_SECRET_BYTES = 48;
    public static final int MIN_PASSWORD_LENGTH = 16;

    /** Các giá trị giả đã commit trong repo. So khớp không phân biệt hoa thường. */
    private static final Set<String> KNOWN_DEV_VALUES = Set.of(
            "dev-only-secret-khong-dung-cho-production-doi-truoc-khi-deploy-32b",
            "ris_dev_pw",
            "root_dev_pw",
            "orthanc",
            "password",
            "changeme",
            "change-me");

    /** Dấu hiệu giá trị mẫu còn sót từ file .env.example. */
    private static final List<String> PLACEHOLDER_MARKERS = List.of("dev-only", "changeme", "change-me", "<", "example");

    private ProductionSecretPolicy() {
    }

    /**
     * @return danh sách vi phạm (rỗng = hợp lệ). Thông điệp không bao giờ chứa giá trị bí mật.
     */
    public static List<String> violations(String jwtSecret,
                                          String datasourcePassword,
                                          String pacsPassword,
                                          String corsAllowedOrigins) {
        List<String> errors = new ArrayList<>();

        if (isBlank(jwtSecret)) {
            errors.add("app.security.jwt.secret trong");
        } else {
            if (jwtSecret.getBytes(StandardCharsets.UTF_8).length < MIN_JWT_SECRET_BYTES) {
                errors.add("app.security.jwt.secret ngan hon " + MIN_JWT_SECRET_BYTES + " byte");
            }
            if (looksLikeDevValue(jwtSecret)) {
                errors.add("app.security.jwt.secret van la gia tri dev/mau da commit trong repo");
            }
        }

        checkPassword("spring.datasource.password", datasourcePassword, errors);
        checkPassword("app.pacs.password", pacsPassword, errors);

        if (isBlank(corsAllowedOrigins)) {
            errors.add("app.cors.allowed-origins trong");
        } else {
            for (String raw : corsAllowedOrigins.split(",")) {
                String origin = raw.trim().toLowerCase(Locale.ROOT);
                if (origin.equals("*")
                        || origin.contains("localhost")
                        || origin.contains("127.0.0.1")
                        || origin.contains("[::1]")) {
                    errors.add("app.cors.allowed-origins chua origin dev/wildcard: " + raw.trim());
                }
            }
        }
        return errors;
    }

    private static void checkPassword(String key, String value, List<String> errors) {
        if (isBlank(value)) {
            errors.add(key + " trong");
            return;
        }
        if (value.length() < MIN_PASSWORD_LENGTH) {
            errors.add(key + " ngan hon " + MIN_PASSWORD_LENGTH + " ky tu");
        }
        if (looksLikeDevValue(value)) {
            errors.add(key + " van la gia tri dev/mau da commit trong repo");
        }
    }

    private static boolean looksLikeDevValue(String value) {
        String v = value.trim().toLowerCase(Locale.ROOT);
        if (KNOWN_DEV_VALUES.contains(v)) {
            return true;
        }
        for (String marker : PLACEHOLDER_MARKERS) {
            if (v.contains(marker)) {
                return true;
            }
        }
        return false;
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }
}
