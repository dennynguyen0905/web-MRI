package com.vrris.pacs.config;

import com.vrris.pacs.rule.ProductionSecretPolicy;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Chặn backend khởi động ở profile "prod" khi cấu hình bí mật còn là giá trị dev/mẫu.
 * Quy tắc nằm ở rule/ProductionSecretPolicy; lớp này chỉ đọc cấu hình và ném lỗi.
 *
 * Pod khởi động hỏng sẽ CrashLoopBackOff, rolling update dừng lại và bản cũ tiếp tục phục vụ
 * (maxUnavailable: 0 trong deploy/overlays/hardened) - an toàn hơn chạy với JWT secret công khai.
 */
@Component
@Profile("prod")
public class ProductionConfigGuard implements InitializingBean {

    private final String jwtSecret;
    private final String datasourcePassword;
    private final String pacsPassword;
    private final String corsAllowedOrigins;

    public ProductionConfigGuard(@Value("${app.security.jwt.secret:}") String jwtSecret,
                                 @Value("${spring.datasource.password:}") String datasourcePassword,
                                 @Value("${app.pacs.password:}") String pacsPassword,
                                 @Value("${app.cors.allowed-origins:}") String corsAllowedOrigins) {
        this.jwtSecret = jwtSecret;
        this.datasourcePassword = datasourcePassword;
        this.pacsPassword = pacsPassword;
        this.corsAllowedOrigins = corsAllowedOrigins;
    }

    @Override
    public void afterPropertiesSet() {
        List<String> errors = ProductionSecretPolicy.violations(
                jwtSecret, datasourcePassword, pacsPassword, corsAllowedOrigins);
        if (!errors.isEmpty()) {
            throw new IllegalStateException(
                    "Cau hinh production khong an toan, dung khoi dong (doc/19-van-hanh-production.md muc 3): "
                            + String.join("; ", errors));
        }
    }
}
