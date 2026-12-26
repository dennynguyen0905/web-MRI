package com.vrris.pacs.audit;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.dao.AuditLogDao;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.AuditLog;
import jakarta.servlet.http.HttpServletRequest;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Ghi audit_log bằng AOP, ĐỒNG BỘ: chạy trong cùng luồng với method nghiệp vụ, trước khi request trả về.
 * Không gọi tay trong tầng service.
 *
 * <p><b>Transaction khi ghi thành công.</b> Method nghiệp vụ chạy trong transaction GHI thì ghi audit
 * cùng transaction đó, nên dữ liệu và audit cùng commit hoặc cùng rollback. Method chạy trong
 * transaction chỉ-đọc (mọi method đọc, kể cả đăng nhập) thì ghi bằng một transaction riêng
 * REQUIRES_NEW, vẫn đồng bộ trước khi trả kết quả. Lý do: Spring đặt connection JDBC ở chế độ
 * read-only và MySQL từ chối INSERT, nên trước đây mọi endpoint đọc có @Audited và cả đăng nhập đều
 * trả 500 khi chạy trên MySQL thật — test dùng @Transactional KHÔNG phát hiện được lỗi này. Method
 * đọc không có dữ liệu nghiệp vụ nào cần commit chung nên tách transaction không làm mất tính nguyên tử.
 *
 * <p><b>Khi thao tác thất bại.</b> Chỉ ghi nếu thất bại vì lý do BẢO MẬT: đăng nhập sai (401 trên
 * method đăng nhập, ghi LOGIN_FAILED) và bị từ chối quyền ở tầng service (403, ghi ACCESS_DENIED).
 * Dòng này ghi bằng transaction riêng vì transaction nghiệp vụ sẽ rollback cùng exception; lỗi khi
 * ghi chỉ log cảnh báo, không che exception gốc. Các thất bại khác (404, 409, 422) không ghi.
 * Từ chối bởi @PreAuthorize ở controller xảy ra TRƯỚC khi vào service nên không đi qua aspect này,
 * trường hợp đó do AccessDeniedAuditListener ghi.
 *
 * <p><b>Nguồn của patient_id:</b> CHỈ từ tham số method hoặc từ AuditContext, không suy luận.
 * entity_id: tham số, rồi AuditContext, rồi thuộc tính của giá trị trả về. Giá trị trước và sau khi
 * sửa lấy từ AuditContext và được serialize sang JSON.
 */
@Aspect
@Component
public class AuditLogAspect {

    private static final Logger log = LoggerFactory.getLogger(AuditLogAspect.class);

    /** Khớp độ dài cột tương ứng trong bảng audit_log. */
    private static final int MAX_USERNAME_LENGTH = 100;
    private static final int MAX_IP_LENGTH = 45;

    private final AuditLogDao auditLogDao;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate requiresNew;
    private final Clock clock;

    public AuditLogAspect(AuditLogDao auditLogDao, ObjectMapper objectMapper,
                          PlatformTransactionManager transactionManager, Clock clock) {
        this.auditLogDao = auditLogDao;
        this.objectMapper = objectMapper;
        this.requiresNew = new TransactionTemplate(transactionManager);
        this.requiresNew.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.clock = clock;
    }

    @Around("@annotation(audited)")
    public Object around(ProceedingJoinPoint joinPoint, Audited audited) throws Throwable {
        AuditContext.Scope outer = AuditContext.suspend();
        try {
            Object result;
            try {
                result = joinPoint.proceed();
            } catch (Throwable ex) {
                recordSecurityFailure(joinPoint, audited, ex);
                throw ex;
            }

            AuditLog entry = baseEntry(audited.action(), audited.entityType());
            entry.setPatientId(resolvePatientId(joinPoint, audited));
            entry.setEntityId(resolveEntityId(joinPoint, audited, result));
            entry.setBeforeValue(toJson(AuditContext.before()));
            entry.setAfterValue(toJson(AuditContext.after()));
            persistSuccess(entry);
            return result;
        } finally {
            AuditContext.restore(outer);
        }
    }

    private void persistSuccess(AuditLog entry) {
        boolean writableTx = TransactionSynchronizationManager.isActualTransactionActive()
                && !TransactionSynchronizationManager.isCurrentTransactionReadOnly();
        if (writableTx) {
            auditLogDao.save(entry);
        } else {
            requiresNew.executeWithoutResult(status -> auditLogDao.save(entry));
        }
    }

    private void recordSecurityFailure(ProceedingJoinPoint joinPoint, Audited audited, Throwable ex) {
        AuditAction failureAction = classifySecurityFailure(audited, ex);
        if (failureAction == null) {
            return;
        }
        try {
            AuditLog entry = baseEntry(failureAction, audited.entityType());
            Long patientId = longArg(joinPoint, audited.patientIdArg());
            entry.setPatientId(patientId != null ? patientId : AuditContext.patientId());
            Long entityId = longArg(joinPoint, audited.entityIdArg());
            entry.setEntityId(entityId != null ? entityId : AuditContext.entityId());
            Map<String, Object> detail = new LinkedHashMap<>();
            detail.put("attempted_action", audited.action().name());
            detail.put("error_code", ex instanceof ApiException api ? api.getCode() : "FORBIDDEN");
            entry.setAfterValue(toJson(detail));
            requiresNew.executeWithoutResult(status -> auditLogDao.save(entry));
        } catch (RuntimeException auditEx) {
            log.warn("Khong ghi duoc audit {} cho {}: {}", failureAction, audited.entityType(), auditEx.getMessage());
        }
    }

    private static AuditAction classifySecurityFailure(Audited audited, Throwable ex) {
        if (ex instanceof AccessDeniedException) {
            return AuditAction.ACCESS_DENIED;
        }
        if (ex instanceof ApiException api) {
            if (api.getStatus() == HttpStatus.UNAUTHORIZED && audited.action() == AuditAction.LOGIN) {
                return AuditAction.LOGIN_FAILED;
            }
            if (api.getStatus() == HttpStatus.FORBIDDEN) {
                return AuditAction.ACCESS_DENIED;
            }
        }
        return null;
    }

    private AuditLog baseEntry(AuditAction action, AuditEntityType entityType) {
        AuditLog entry = new AuditLog();
        entry.setActorUsername(truncate(currentUsername(), MAX_USERNAME_LENGTH));
        entry.setAction(action);
        entry.setEntityType(entityType);
        entry.setIpAddress(truncate(currentIpAddress(), MAX_IP_LENGTH));
        entry.setOccurredAt(LocalDateTime.now(clock));
        return entry;
    }

    private String toJson(Object value) {
        if (value == null) {
            return null;
        }
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException ex) {
            log.warn("Khong serialize duoc snapshot audit: {}", ex.getMessage());
            return null;
        }
    }

    /**
     * patient_id chỉ đến từ hai nguồn TƯỜNG MINH: tham số của method, hoặc service tự khai báo qua
     * AuditContext.
     *
     * Trước đây còn hai nguồn suy luận bằng reflection: đọc thuộc tính "patientId" của giá trị TRẢ VỀ,
     * và quét mọi THAM SỐ tìm thuộc tính cùng tên. Đã bỏ, vì như vậy nội dung audit_log phụ thuộc vào
     * tên trường của DTO: thêm một trường patientId vào một DTO không liên quan là đủ để đổi giá trị
     * ghi vào audit_log của method khác, mà không ai sửa gì ở đây và không test nào đỏ. Với dữ liệu
     * bệnh nhân thì phải đọc code là biết, không đoán.
     */
    private Long resolvePatientId(ProceedingJoinPoint joinPoint, Audited audited) {
        Long id = longArg(joinPoint, audited.patientIdArg());
        return id != null ? id : AuditContext.patientId();
    }

    /**
     * entity_id lấy theo thứ tự: tham số của method, rồi AuditContext, rồi thuộc tính của chính giá trị
     * TRẢ VỀ.
     *
     * Nhánh cuối vẫn là reflection nhưng bó hẹp ở giá trị trả về của đúng method đó, và id của resource
     * vừa tạo hoặc vừa đọc là không nhập nhằng.
     */
    private Long resolveEntityId(ProceedingJoinPoint joinPoint, Audited audited, Object result) {
        Long id = longArg(joinPoint, audited.entityIdArg());
        if (id != null) {
            return id;
        }
        if (AuditContext.entityId() != null) {
            return AuditContext.entityId();
        }
        return extractLongProperty(result, "entityId", "studyId", "id");
    }

    /**
     * Đọc một thuộc tính số theo kiểu accessor của record hoặc getter thông thường.
     *
     * Chỉ bỏ qua lỗi "không có method" hoặc không gọi được qua reflection; lỗi thật bên trong accessor
     * vẫn được ghi log.
     */
    private static Long extractLongProperty(Object target, String... names) {
        if (target == null) {
            return null;
        }
        for (String name : names) {
            Method method = findAccessor(target.getClass(), name);
            if (method == null) {
                continue;
            }
            try {
                Object val = method.invoke(target);
                if (val instanceof Number n) {
                    return n.longValue();
                }
            } catch (IllegalAccessException | InvocationTargetException ex) {
                log.debug("Khong doc duoc thuoc tinh audit '{}' cua {}: {}", name,
                        target.getClass().getSimpleName(), ex.getMessage());
            }
        }
        return null;
    }

    private static Method findAccessor(Class<?> clazz, String name) {
        String getter = "get" + Character.toUpperCase(name.charAt(0)) + name.substring(1);
        for (String candidate : new String[]{name, getter}) {
            try {
                Method method = clazz.getMethod(candidate);
                if (method.getParameterCount() == 0) {
                    return method;
                }
            } catch (NoSuchMethodException ignored) {
                // Thử tiếp tên còn lại.
            }
        }
        return null;
    }

    /** Tham số thứ `index` của method dưới dạng Long; null nếu không có hoặc không phải số. */
    private static Long longArg(ProceedingJoinPoint joinPoint, int index) {
        if (index < 0) {
            return null;
        }
        Object[] args = joinPoint.getArgs();
        if (index >= args.length || !(args[index] instanceof Number number)) {
            return null;
        }
        return number.longValue();
    }

    private static String currentUsername() {
        String fromContext = AuditContext.actorUsername();
        if (fromContext != null && !fromContext.isBlank()) {
            return fromContext;
        }
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication == null || authentication.getPrincipal() == null
                ? "system" : String.valueOf(authentication.getPrincipal());
    }

    /**
     * Địa chỉ IP của người gọi.
     *
     * Header X-Forwarded-For chỉ được tin khi request đến từ proxy nội bộ (loopback hoặc dải IP riêng).
     * Request đến thẳng từ IP công khai có thể tự đặt header này để giả mạo IP trong audit_log, nên khi
     * đó dùng địa chỉ kết nối thật.
     */
    private static String currentIpAddress() {
        if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes)) {
            return null;
        }
        HttpServletRequest request = attributes.getRequest();
        String remoteAddr = request.getRemoteAddr();
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank() && isTrustedProxy(remoteAddr)) {
            // Lấy IP đầu tiên. Lưu ý: nginx nối thêm ($proxy_add_x_forwarded_for) chứ không ghi đè, nên giá trị này
            // có thể do client tự đặt.
            return forwarded.split(",")[0].trim();
        }
        return remoteAddr;
    }

    static boolean isTrustedProxy(String remoteAddr) {
        if (remoteAddr == null || remoteAddr.isBlank() || !looksLikeIpLiteral(remoteAddr)) {
            return false;
        }
        try {
            InetAddress address = InetAddress.getByName(remoteAddr);
            if (address.isLoopbackAddress() || address.isSiteLocalAddress() || address.isLinkLocalAddress()) {
                return true;
            }
            // Dải IPv6 nội bộ fc00::/7 — Java không coi là site-local nên phải tự kiểm.
            return address instanceof Inet6Address && (address.getAddress()[0] & 0xfe) == 0xfc;
        } catch (UnknownHostException ex) {
            return false;
        }
    }

    /** Chỉ nhận IP dạng số, để InetAddress không đi tra DNS khi giá trị là một tên miền. */
    private static boolean looksLikeIpLiteral(String value) {
        return value.chars().allMatch(c -> Character.digit(c, 16) >= 0 || c == '.' || c == ':');
    }

    private static String truncate(String value, int max) {
        return value == null || value.length() <= max ? value : value.substring(0, max);
    }
}
