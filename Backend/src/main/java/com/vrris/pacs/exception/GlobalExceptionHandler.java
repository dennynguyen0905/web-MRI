package com.vrris.pacs.exception;

import com.fasterxml.jackson.databind.JsonMappingException;
import com.fasterxml.jackson.databind.exc.InvalidFormatException;
import jakarta.persistence.LockTimeoutException;
import jakarta.persistence.OptimisticLockException;
import jakarta.persistence.PessimisticLockException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

/**
 * Đổi mọi exception thành một dạng JSON lỗi duy nhất cho toàn bộ API.
 *
 * <p>Vì có handler cho {@code Exception} ở cuối, MỌI exception của Spring MVC (body không phải JSON,
 * sai HTTP method, URL lạ, thiếu tham số...) đều rơi vào đây trước bộ xử lý mặc định của Spring —
 * nếu không có handler riêng, chúng sẽ bị trả nhầm thành 500. Vì vậy từng loại được map rõ về đúng
 * mã 4xx bên dưới.
 *
 * <p>Về log: lỗi 5xx ghi mức error kèm stack trace, để còn dấu vết điều tra; lỗi 4xx do người dùng
 * ghi mức debug, info hoặc warn, không kèm stack trace và không để chi tiết SQL lọt ra response.
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    private final ApplicationEventPublisher events;

    public GlobalExceptionHandler(ApplicationEventPublisher events) {
        this.events = events;
    }

    @ExceptionHandler(ApiException.class)
    public ResponseEntity<ApiError> handleApiException(ApiException ex) {
        if (ex.getStatus().is5xxServerError()) {
            log.error("ApiException {} {}: {}", ex.getStatus().value(), ex.getCode(), ex.getMessage(), ex);
        } else {
            log.debug("ApiException {} {}: {}", ex.getStatus().value(), ex.getCode(), ex.getMessage());
        }
        return ResponseEntity.status(ex.getStatus()).body(ApiError.of(ex.getCode(), ex.getMessage()));
    }

    /**
     * Bị từ chối quyền.
     *
     * @PreAuthorize là AOP trên method, nên khi bị chặn nó ném exception TRONG LÚC Spring gọi controller
     * và lớp này bắt được trước khi exception tới tầng filter. Vì vậy RestAccessDeniedHandler thực tế
     * không chạy với @PreAuthorize; nó chỉ còn ý nghĩa nếu sau này có luật chặn ở tầng filter.
     * Giữ cả hai, cùng trả một dạng JSON lỗi.
     *
     * RBAC-14 / IN-15: mỗi lần 403 phải để lại một dòng audit_log. AuditLogAspect chỉ bắt được 403
     * ném từ tầng service; 403 do @PreAuthorize dừng ngay tại đây, trước khi vào service, nên phải
     * ghi từ chỗ này. Phát sự kiện thay vì gọi thẳng tầng audit để không tạo vòng phụ thuộc
     * exception <-> audit (luật ArchUnit L7) — xem AccessDeniedAuditEvent.
     */
    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ApiError> handleAccessDenied(AccessDeniedException ex, HttpServletRequest request) {
        log.debug("Access denied: {}", ex.getMessage());
        events.publishEvent(new AccessDeniedAuditEvent(
                request.getMethod(), request.getRequestURI(), "FORBIDDEN"));
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(ApiError.of("FORBIDDEN", "Khong co quyen truy cap"));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ApiError> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        String issue = "Gia tri khong hop le cho tham so '" + ex.getName() + "'";
        return validationError(issue, List.of(new ApiErrorDetail(ex.getName(), issue)));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiError> handleValidation(MethodArgumentNotValidException ex) {
        List<ApiErrorDetail> details = ex.getBindingResult().getFieldErrors().stream()
                .map(fe -> new ApiErrorDetail(fe.getField(), fe.getDefaultMessage()))
                .toList();
        return validationError("Request khong hop le", details);
    }

    /** Lỗi ràng buộc trên tham số đường dẫn hoặc query. */
    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ApiError> handleConstraintViolation(ConstraintViolationException ex) {
        List<ApiErrorDetail> details = ex.getConstraintViolations().stream()
                .map(v -> new ApiErrorDetail(String.valueOf(v.getPropertyPath()), v.getMessage()))
                .toList();
        return validationError("Request khong hop le", details);
    }

    /**
     * Body không phải JSON hợp lệ, sai kiểu dữ liệu, hoặc giá trị enum không tồn tại.
     *
     * Với enum, thông báo liệt kê luôn các giá trị hợp lệ để người gọi sửa được ngay.
     */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiError> handleNotReadable(HttpMessageNotReadableException ex) {
        if (ex.getCause() instanceof InvalidFormatException ife) {
            String field = jsonPath(ife);
            String issue = ife.getTargetType() != null && ife.getTargetType().isEnum()
                    ? "Gia tri '" + ife.getValue() + "' khong hop le, chi nhan: " + enumValues(ife.getTargetType())
                    : "Gia tri '" + ife.getValue() + "' sai kieu du lieu";
            return validationError("Gia tri khong hop le cho truong '" + field + "'",
                    List.of(new ApiErrorDetail(field, issue)));
        }
        if (ex.getCause() instanceof JsonMappingException jme && !jme.getPath().isEmpty()) {
            String field = jsonPath(jme);
            return validationError("Gia tri khong hop le cho truong '" + field + "'",
                    List.of(new ApiErrorDetail(field, "Sai kieu du lieu hoac dinh dang")));
        }
        return validationError("Body khong phai JSON hop le hoac bi thieu", null);
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ApiError> handleMissingParam(MissingServletRequestParameterException ex) {
        String issue = "Thieu tham so bat buoc '" + ex.getParameterName() + "'";
        return validationError(issue, List.of(new ApiErrorDetail(ex.getParameterName(), issue)));
    }

    /** Thiếu một phần của form multipart (ví dụ không gửi `files`). */
    @ExceptionHandler(MissingServletRequestPartException.class)
    public ResponseEntity<ApiError> handleMissingPart(MissingServletRequestPartException ex) {
        String issue = "Thieu phan bat buoc '" + ex.getRequestPartName() + "'";
        return validationError(issue, List.of(new ApiErrorDetail(ex.getRequestPartName(), issue)));
    }

    /** Request multipart vượt spring.servlet.multipart.max-file-size / max-request-size. */
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ApiError> handleUploadTooLarge(MaxUploadSizeExceededException ex) {
        log.warn("Tai len vuot gioi han dung luong: {}", ex.getMessage());
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
                .body(ApiError.of("PAYLOAD_TOO_LARGE", "Dung luong tai len vuot gioi han cua may chu"));
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ApiError> handleMethodNotSupported(HttpRequestMethodNotSupportedException ex) {
        return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED)
                .body(ApiError.of("METHOD_NOT_ALLOWED", "Phuong thuc " + ex.getMethod() + " khong duoc ho tro"));
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ApiError> handleMediaType(HttpMediaTypeNotSupportedException ex) {
        return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE)
                .body(ApiError.of("UNSUPPORTED_MEDIA_TYPE", "Content-Type khong duoc ho tro"));
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ApiError> handleNoResource(NoResourceFoundException ex) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(ApiError.of("NOT_FOUND", "Khong tim thay duong dan yeu cau"));
    }

    /**
     * Vi phạm ràng buộc của CSDL: trùng khóa duy nhất, NOT NULL, khóa ngoại — thường do hai request đồng
     * thời cùng vượt qua bước kiểm tra ở tầng service.
     *
     * KHÔNG đưa message SQL vào response vì sẽ lộ tên bảng, tên cột và giá trị; chỉ ghi log phía server.
     */
    @ExceptionHandler({DataIntegrityViolationException.class, org.hibernate.exception.ConstraintViolationException.class})
    public ResponseEntity<ApiError> handleDataIntegrity(RuntimeException ex) {
        log.warn("Vi pham rang buoc du lieu: {}", rootMessage(ex));
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(ApiError.of("DATA_CONFLICT",
                        "Du lieu xung dot voi ban ghi da co (trung khoa duy nhat hoac vi pham rang buoc)"));
    }

    /** Khóa lạc quan: bản ghi đã bị người khác sửa giữa lúc đọc và lúc ghi. */
    @ExceptionHandler({OptimisticLockingFailureException.class, OptimisticLockException.class})
    public ResponseEntity<ApiError> handleOptimisticLock(RuntimeException ex) {
        log.info("Xung dot cap nhat dong thoi: {}", ex.getMessage());
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(ApiError.of("CONCURRENT_MODIFICATION",
                        "Du lieu vua bi nguoi khac thay doi, vui long tai lai va thu lai"));
    }

    /**
     * Khóa bi quan: chờ khóa dòng quá lâu, hoặc MySQL hủy transaction để gỡ deadlock (doc/17 mục 4.4).
     *
     * Transaction đã rollback nên không có gì được ghi, người dùng chỉ cần thử lại.
     */
    @ExceptionHandler({PessimisticLockingFailureException.class, PessimisticLockException.class,
            LockTimeoutException.class})
    public ResponseEntity<ApiError> handlePessimisticLock(RuntimeException ex) {
        log.warn("Khong lay duoc khoa du lieu: {}", rootMessage(ex));
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(ApiError.of("RESOURCE_BUSY",
                        "Du lieu dang duoc nguoi khac cap nhat, vui long thu lai sau vai giay"));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiError> handleUnexpected(Exception ex) {
        log.error("Loi khong mong doi", ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(ApiError.of("INTERNAL_ERROR", "Loi he thong khong mong doi"));
    }

    private static ResponseEntity<ApiError> validationError(String message, List<ApiErrorDetail> details) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(ApiError.of("VALIDATION_ERROR", message, details));
    }

    private static String jsonPath(JsonMappingException ex) {
        return ex.getPath().stream()
                .map(ref -> ref.getFieldName() != null ? ref.getFieldName() : "[" + ref.getIndex() + "]")
                .collect(Collectors.joining("."));
    }

    private static String enumValues(Class<?> enumType) {
        return Arrays.stream(enumType.getEnumConstants()).map(String::valueOf).collect(Collectors.joining(", "));
    }

    private static String rootMessage(Throwable ex) {
        Throwable root = ex;
        while (root.getCause() != null && root.getCause() != root) {
            root = root.getCause();
        }
        return root.getMessage();
    }
}
