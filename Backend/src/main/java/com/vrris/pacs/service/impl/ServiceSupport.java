package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dto.response.PatientResponse;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.mapper.PatientMapper;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.rule.AgeCalculator;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.LocalDate;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Tiện ích nội bộ dùng chung cho tầng service: chuẩn hóa phân trang, sắp xếp, chuỗi tìm kiếm,
 * lấy người đang đăng nhập và map bệnh nhân sang DTO kèm tuổi.
 *
 * Để package-private trong service.impl để không phá kiến trúc phân tầng.
 */
final class ServiceSupport {

    static final int DEFAULT_PAGE_SIZE = 20;
    static final int MAX_PAGE_SIZE = 200;
    static final int MAX_EXPORT_ROWS = 5000;

    record SortSpec(String field, boolean ascending) {
    }

    private ServiceSupport() {
    }

    /** Số trang: null hoặc nhỏ hơn 1 thì trả về trang 1. */
    static int safePage(Integer page) {
        return (page == null || page < 1) ? 1 : page;
    }

    /** Kích thước trang theo mặc định và giới hạn chung của hệ thống. */
    static int safePageSize(Integer pageSize) {
        return safePageSize(pageSize, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    }

    /** Null hoặc nhỏ hơn 1 thì dùng mặc định; lớn hơn giới hạn thì cắt về giới hạn. */
    static int safePageSize(Integer pageSize, int defaultSize, int maxSize) {
        return (pageSize == null || pageSize < 1) ? defaultSize : Math.min(pageSize, maxSize);
    }

    /** Số dòng khớp vượt giới hạn xuất thì trả 422, để không xuất một file thiếu dòng mà người dùng không biết. */
    static void rejectTooManyExportRows(long total, String what) {
        if (total > MAX_EXPORT_ROWS) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "EXPORT_TOO_MANY_ROWS",
                    "Bo loc khop " + total + " " + what + ", vuot gioi han xuat " + MAX_EXPORT_ROWS
                            + " dong - hay thu hep bo loc");
        }
    }

    /** Chuỗi rỗng hoặc chỉ có khoảng trắng thành null; còn lại thì trim. */
    static String blankToNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }

    /** Chuỗi về dạng viết thường đã trim; null nếu rỗng. */
    static String normalizeLower(String value) {
        return (value == null || value.isBlank()) ? null : value.trim().toLowerCase(Locale.ROOT);
    }

    /** Parse tham số sort dạng "trường,chiều"; trường ngoài whitelist hoặc chiều sai thì báo lỗi 400. */
    static SortSpec parseSort(String sort, Map<String, String> sortableFields,
                              String defaultField, boolean defaultAscending) {
        if (sort == null || sort.isBlank()) {
            return new SortSpec(defaultField, defaultAscending);
        }
        String[] parts = sort.split(",", 2);
        String rawField = parts[0].trim();
        String entityField = sortableFields.get(rawField);
        if (entityField == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Gia tri khong hop le cho tham so 'sort': truong '" + rawField + "' khong ho tro sap xep");
        }
        String direction = parts.length > 1 ? parts[1].trim().toLowerCase(Locale.ROOT) : "asc";
        if (!direction.equals("asc") && !direction.equals("desc")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Gia tri khong hop le cho tham so 'sort': chieu sap xep phai la 'asc' hoac 'desc'");
        }
        return new SortSpec(entityField, direction.equals("asc"));
    }

    /** Chuỗi thành hằng enum; rỗng thì trả null; giá trị không thuộc enum thì báo lỗi 400. */
    static <E extends Enum<E>> E parseEnumOrNull(String raw, Class<E> enumType, String paramName) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return Enum.valueOf(enumType, raw);
        } catch (IllegalArgumentException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Gia tri khong hop le cho tham so '" + paramName + "'");
        }
    }

    /** Authentication hiện tại trong SecurityContext. */
    static Authentication currentAuth() {
        return SecurityContextHolder.getContext().getAuthentication();
    }

    /** Username người đang đăng nhập; trả "system" nếu chưa xác thực. */
    static String currentUsername() {
        Authentication auth = currentAuth();
        return (auth == null || auth.getPrincipal() == null) ? "system" : String.valueOf(auth.getPrincipal());
    }

    /** Bản ghi app_user của người đang đăng nhập; rỗng nếu chưa xác thực. */
    static Optional<AppUser> currentUser(AppUserDao appUserDao) {
        Authentication auth = currentAuth();
        if (auth == null || !auth.isAuthenticated() || "anonymousUser".equals(auth.getPrincipal())) {
            return Optional.empty();
        }
        return appUserDao.findByUsername(auth.getName());
    }

    /** Người gọi có quyền này hay không. */
    static boolean hasAuthority(Authentication auth, String authority) {
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals(authority));
    }

    /** Người gọi có ít nhất một trong các quyền truyền vào hay không. */
    static boolean hasAnyAuthority(Authentication auth, String... authorities) {
        if (auth == null) {
            return false;
        }
        for (String authority : authorities) {
            if (hasAuthority(auth, authority)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Map bệnh nhân sang DTO và tính kèm tuổi theo ngày sinh cùng độ chính xác của nó.
     *
     * {@code today} do nơi gọi truyền vào, không gọi LocalDate.now() ở đây, để test đặt được
     * "hôm nay là ngày X" mà không phải đổi giờ hệ thống.
     */
    static PatientResponse toPatientResponseWithAge(Patient patient, PatientMapper patientMapper, LocalDate today) {
        PatientResponse base = patientMapper.toResponse(patient);
        if (patient.getDateOfBirth() == null) {
            return base;
        }
        AgeCalculator.Result result = AgeCalculator.calculate(
                patient.getDateOfBirth(), patient.getDobPrecision(), today);
        return new PatientResponse(base.id(), base.patientCode(), base.hisPatientId(), base.fullName(),
                base.dateOfBirth(), base.dobPrecision(), result.years(), result.approximate(),
                base.gender(), base.socialInsuranceNo(), base.phone(), base.address(),
                base.createdAt(), base.updatedAt());
    }
}
