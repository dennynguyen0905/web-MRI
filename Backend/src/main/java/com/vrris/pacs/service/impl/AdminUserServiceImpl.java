package com.vrris.pacs.service.impl;

import com.vrris.pacs.audit.AuditContext;
import com.vrris.pacs.audit.Audited;
import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.RoleDao;
import com.vrris.pacs.dto.request.AdminPasswordResetRequest;
import com.vrris.pacs.dto.request.AdminUserCreateRequest;
import com.vrris.pacs.dto.request.AdminUserUpdateRequest;
import com.vrris.pacs.dto.response.AdminUserResponse;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.enums.UserRole;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.Role;
import com.vrris.pacs.service.AdminUserService;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import static com.vrris.pacs.service.impl.ServiceSupport.blankToNull;
import static com.vrris.pacs.service.impl.ServiceSupport.currentUsername;
import static com.vrris.pacs.service.impl.ServiceSupport.normalizeLower;

/** Quản trị tài khoản nhân sự và phân quyền RBAC dành riêng cho ADMIN. */
@Service
public class AdminUserServiceImpl implements AdminUserService {

    private final AppUserDao appUserDao;
    private final RoleDao roleDao;
    private final DepartmentDao departmentDao;
    private final PasswordEncoder passwordEncoder;
    private final Clock clock;

    public AdminUserServiceImpl(AppUserDao appUserDao, RoleDao roleDao, DepartmentDao departmentDao,
                                PasswordEncoder passwordEncoder, Clock clock) {
        this.appUserDao = appUserDao;
        this.roleDao = roleDao;
        this.departmentDao = departmentDao;
        this.passwordEncoder = passwordEncoder;
        this.clock = clock;
    }

    @Override
    @Transactional(readOnly = true)
    public List<AdminUserResponse> listUsers(String q, String role, Long departmentId, Boolean isActive) {
        String search = normalizeLower(q);
        String roleFilter = blankToNull(role);
        if (roleFilter != null) {
            roleFilter = roleFilter.toUpperCase(Locale.ROOT);
        }
        String finalRoleFilter = roleFilter;

        return appUserDao.findAllOrdered().stream()
                .filter(u -> {
                    if (isActive != null && !isActive.equals(u.getIsActive())) {
                        return false;
                    }
                    if (departmentId != null && !departmentId.equals(u.getDepartmentId())) {
                        return false;
                    }
                    if (finalRoleFilter != null && u.getRoles().stream()
                            .noneMatch(r -> finalRoleFilter.equals(r.getCode()))) {
                        return false;
                    }
                    if (search != null) {
                        boolean hit = containsIgnoreCase(u.getUsername(), search)
                                || containsIgnoreCase(u.getFullName(), search)
                                || containsIgnoreCase(u.getEmail(), search);
                        if (!hit) {
                            return false;
                        }
                    }
                    return true;
                })
                .map(this::toResponse)
                .toList();
    }

    @Override
    @Transactional
    @Audited(action = AuditAction.CREATE, entityType = AuditEntityType.APP_USER)
    public AdminUserResponse createUser(AdminUserCreateRequest request) {
        String username = request.username().trim().toLowerCase(Locale.ROOT);
        if (username.isEmpty() || !username.matches("^[a-z0-9._-]{3,100}$")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Ten dang nhap chi gom chu thuong, so, '.', '_' hoac '-' (tu 3 ky tu)");
        }
        if (appUserDao.findByUsername(username).isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "USER_DUPLICATE_USERNAME",
                    "Ten dang nhap '" + username + "' da ton tai");
        }
        if (request.departmentId() != null && departmentDao.findById(request.departmentId()).isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "USER_DEPARTMENT_NOT_FOUND",
                    "Khong tim thay khoa/phong id=" + request.departmentId());
        }

        Set<Role> resolvedRoles = resolveRoles(request.roles());

        AppUser user = new AppUser();
        user.setUsername(username);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setFullName(request.fullName().trim());
        user.setEmail(blankToNull(request.email()));
        user.setDepartmentId(request.departmentId());
        user.setIsActive(request.isActive() == null ? Boolean.TRUE : request.isActive());
        user.setCreatedAt(LocalDateTime.now(clock));
        user.setRoles(resolvedRoles);

        AppUser saved = appUserDao.save(user);
        AuditContext.recordEntityId(saved.getId());
        AuditContext.recordAfter(auditSnapshot(saved));
        return toResponse(saved);
    }

    @Override
    @Transactional
    @Audited(action = AuditAction.UPDATE, entityType = AuditEntityType.APP_USER, entityIdArg = 0)
    public AdminUserResponse updateUser(Long id, AdminUserUpdateRequest request) {
        AppUser user = appUserDao.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND",
                        "Khong tim thay tai khoan id=" + id));

        Map<String, Object> before = auditSnapshot(user);

        boolean nextActive = request.isActive() != null ? request.isActive() : Boolean.TRUE.equals(user.getIsActive());
        Set<Role> nextRoles = request.roles() != null ? resolveRoles(request.roles()) : user.getRoles();
        boolean currentlyAdmin = hasAdminRole(user.getRoles());
        boolean nextAdmin = hasAdminRole(nextRoles);

        // Chan quan tri vien tu khoa chinh minh hoac tu go quyen ADMIN cua ban than.
        String caller = currentUsername();
        if (caller.equalsIgnoreCase(user.getUsername()) && (!nextActive || !nextAdmin)) {
            throw new ApiException(HttpStatus.CONFLICT, "ADMIN_SELF_LOCK_FORBIDDEN",
                    "Khong the tu khoa tai khoan hoac tu go vai tro ADMIN cua chinh ban");
        }

        // Admin khong duoc tu doi vai tro cua chinh minh (vd tu them RADIOLOGIST/APPROVER de lach D15).
        if (caller.equalsIgnoreCase(user.getUsername()) && request.roles() != null
                && !roleCodes(nextRoles).equals(roleCodes(user.getRoles()))) {
            throw new ApiException(HttpStatus.CONFLICT, "ADMIN_SELF_ROLE_CHANGE_FORBIDDEN",
                    "Khong the tu thay doi vai tro cua chinh ban; hay nho quan tri vien khac thuc hien");
        }

        // Chan khoa hoac go vai tro ADMIN cua quan tri vien dang hoat dong cuoi cung trong he thong.
        if (currentlyAdmin && Boolean.TRUE.equals(user.getIsActive()) && (!nextActive || !nextAdmin)) {
            long activeAdmins = appUserDao.findAllOrdered().stream()
                    .filter(u -> Boolean.TRUE.equals(u.getIsActive()) && hasAdminRole(u.getRoles()))
                    .count();
            if (activeAdmins <= 1) {
                throw new ApiException(HttpStatus.CONFLICT, "LAST_ADMIN_PROTECTED",
                        "He thong phai con it nhat mot tai khoan ADMIN dang hoat dong");
            }
        }

        if (request.fullName() != null) {
            String trimmedName = request.fullName().trim();
            if (trimmedName.isEmpty()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Ho ten khong duoc rong");
            }
            user.setFullName(trimmedName);
        }
        if (request.email() != null) {
            user.setEmail(blankToNull(request.email()));
        }
        if (Boolean.TRUE.equals(request.clearDepartment())) {
            user.setDepartmentId(null);
        } else if (request.departmentId() != null) {
            if (departmentDao.findById(request.departmentId()).isEmpty()) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "USER_DEPARTMENT_NOT_FOUND",
                        "Khong tim thay khoa/phong id=" + request.departmentId());
            }
            user.setDepartmentId(request.departmentId());
        }
        if (request.roles() != null) {
            user.setRoles(nextRoles);
        }
        if (request.isActive() != null) {
            user.setIsActive(request.isActive());
        }

        AppUser saved = appUserDao.save(user);
        AuditContext.recordBefore(before);
        AuditContext.recordAfter(auditSnapshot(saved));
        return toResponse(saved);
    }

    @Override
    @Transactional
    @Audited(action = AuditAction.UPDATE, entityType = AuditEntityType.APP_USER, entityIdArg = 0)
    public void resetPassword(Long id, AdminPasswordResetRequest request) {
        AppUser user = appUserDao.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND",
                        "Khong tim thay tai khoan id=" + id));

        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        appUserDao.save(user);

        Map<String, Object> after = new LinkedHashMap<>();
        after.put("username", user.getUsername());
        after.put("password_reset", true);
        AuditContext.recordAfter(after);
    }

    private Set<Role> resolveRoles(List<String> roleCodes) {
        if (roleCodes == null || roleCodes.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Tai khoan phai co it nhat mot vai tro");
        }
        Set<Role> resolved = new HashSet<>();
        for (String rawCode : roleCodes) {
            if (rawCode == null || rawCode.isBlank()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Ma vai tro khong hop le");
            }
            String normalized = rawCode.trim().toUpperCase(Locale.ROOT);
            try {
                UserRole.valueOf(normalized);
            } catch (IllegalArgumentException ex) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                        "Vai tro khong ton tai: " + rawCode);
            }
            Role role = roleDao.findByCode(normalized)
                    .orElseThrow(() -> new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "ROLE_NOT_FOUND",
                            "Khong tim thay vai tro trong CSDL: " + normalized));
            resolved.add(role);
        }
        return resolved;
    }

    private static Set<String> roleCodes(Set<Role> roles) {
        return roles == null ? Set.of() : roles.stream().map(Role::getCode).collect(java.util.stream.Collectors.toSet());
    }

    private static boolean hasAdminRole(Set<Role> roles) {
        return roles != null && roles.stream().anyMatch(r -> UserRole.ADMIN.name().equals(r.getCode()));
    }

    private static boolean containsIgnoreCase(String value, String lowerQuery) {
        return value != null && value.toLowerCase(Locale.ROOT).contains(lowerQuery);
    }

    private Map<String, Object> auditSnapshot(AppUser user) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("username", user.getUsername());
        map.put("full_name", user.getFullName());
        map.put("email", user.getEmail());
        map.put("department_id", user.getDepartmentId());
        map.put("is_active", user.getIsActive());
        map.put("roles", user.getRoles().stream().map(Role::getCode).sorted().toList());
        return map;
    }

    private AdminUserResponse toResponse(AppUser user) {
        List<String> roles = user.getRoles().stream()
                .map(Role::getCode)
                .sorted()
                .toList();
        return new AdminUserResponse(
                user.getId(),
                user.getUsername(),
                user.getFullName(),
                user.getEmail(),
                user.getDepartmentId(),
                user.getIsActive(),
                user.getCreatedAt(),
                roles
        );
    }
}
