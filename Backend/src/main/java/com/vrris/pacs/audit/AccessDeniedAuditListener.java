package com.vrris.pacs.audit;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.dao.AuditLogDao;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.exception.AccessDeniedAuditEvent;
import com.vrris.pacs.model.AuditLog;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Ghi {@code audit_log} khi một request bị từ chối quyền ở tầng API (RBAC-14, IN-15).
 *
 * <p><b>Lỗ hổng này vá cái gì.</b> {@link AuditLogAspect} chỉ ghi được 403 ném ra từ tầng
 * <i>service</i> (sai người giữ ca, sai luật chuyển trạng thái, CLINICIAN sửa trường định danh…).
 * Còn 403 do {@code @PreAuthorize} ở controller xảy ra <b>trước khi</b> vào service nên không đi
 * qua aspect — chính aspect tự ghi đó là "nợ kỹ thuật đã biết". Hệ quả: phần lớn 403 vì sai vai trò
 * (RBAC-03, 04, 05, 07, 11…) không để lại dòng audit nào, trong khi {@code doc/06} mục 8 RBAC-14
 * yêu cầu "có thêm dòng audit_log ghi người gọi, endpoint, lý do từ chối".
 *
 * <p>Ghi bằng transaction riêng {@code REQUIRES_NEW}: transaction nghiệp vụ (nếu có) sẽ rollback
 * cùng exception, và nhiều endpoint đọc chạy trong transaction chỉ-đọc mà MySQL từ chối INSERT.
 * Lỗi khi ghi audit chỉ log cảnh báo, không được che mất phản hồi 403 gửi cho client.
 *
 * <p>Giá trị {@code ACCESS_DENIED} đã có sẵn trong {@link AuditAction}; cột {@code audit_log.action}
 * là {@code VARCHAR(20)} nên ghi được ngay. Phần còn treo là <b>comment của cột</b> ở
 * {@code V5__audit_and_conflict.sql} chưa liệt kê giá trị này ({@code doc/09} mục 2.2 vẫn
 * [CHƯA CHỐT], và V1–V7 không được sửa) — đó là việc tài liệu, không chặn việc ghi.
 */
@Component
public class AccessDeniedAuditListener {

    private static final Logger log = LoggerFactory.getLogger(AccessDeniedAuditListener.class);

    /** Khớp độ dài cột tương ứng trong bảng audit_log. */
    private static final int MAX_USERNAME_LENGTH = 100;
    private static final int MAX_IP_LENGTH = 45;

    private final AuditLogDao auditLogDao;
    private final ObjectMapper objectMapper;
    private final Clock clock;
    private final TransactionTemplate requiresNew;

    public AccessDeniedAuditListener(AuditLogDao auditLogDao, ObjectMapper objectMapper, Clock clock,
                                     PlatformTransactionManager transactionManager) {
        this.auditLogDao = auditLogDao;
        this.objectMapper = objectMapper;
        this.clock = clock;
        this.requiresNew = new TransactionTemplate(transactionManager);
        this.requiresNew.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @EventListener
    public void onAccessDenied(AccessDeniedAuditEvent event) {
        try {
            AuditLog entry = new AuditLog();
            entry.setActorUsername(truncate(currentUsername(), MAX_USERNAME_LENGTH));
            entry.setAction(AuditAction.ACCESS_DENIED);
            // Từ chối xảy ra trước khi biết là tài nguyên nào, nên ghi theo người gọi.
            entry.setEntityType(AuditEntityType.APP_USER);
            entry.setIpAddress(truncate(currentIpAddress(), MAX_IP_LENGTH));
            entry.setOccurredAt(LocalDateTime.now(clock));

            Map<String, Object> detail = new LinkedHashMap<>();
            detail.put("http_method", event.httpMethod());
            detail.put("path", event.path());
            detail.put("error_code", event.errorCode());
            entry.setAfterValue(toJson(detail));

            requiresNew.executeWithoutResult(status -> auditLogDao.save(entry));
        } catch (RuntimeException ex) {
            log.warn("Khong ghi duoc audit ACCESS_DENIED cho {} {}: {}",
                    event.httpMethod(), event.path(), ex.getMessage());
        }
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException ex) {
            log.warn("Khong serialize duoc chi tiet audit ACCESS_DENIED: {}", ex.getMessage());
            return null;
        }
    }

    private static String currentUsername() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication == null || authentication.getPrincipal() == null
                ? "system" : String.valueOf(authentication.getPrincipal());
    }

    /**
     * Địa chỉ IP của người gọi. Quy tắc tin X-Forwarded-For dùng chung
     * {@link AuditLogAspect#isTrustedProxy(String)} — cùng package, đã có test riêng; không chép lại
     * để hai nơi không lệch nhau khi ai đó sửa quy tắc.
     */
    private static String currentIpAddress() {
        if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes)) {
            return null;
        }
        HttpServletRequest request = attributes.getRequest();
        String remoteAddr = request.getRemoteAddr();
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank() && AuditLogAspect.isTrustedProxy(remoteAddr)) {
            return forwarded.split(",")[0].trim();
        }
        return remoteAddr;
    }

    private static String truncate(String value, int max) {
        return value == null || value.length() <= max ? value : value.substring(0, max);
    }
}
