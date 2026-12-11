package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.RoleDao;
import com.vrris.pacs.dto.request.AdminPasswordResetRequest;
import com.vrris.pacs.dto.request.AdminUserCreateRequest;
import com.vrris.pacs.dto.request.AdminUserUpdateRequest;
import com.vrris.pacs.dto.response.AdminUserResponse;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Role;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AdminUserServiceImplTest {

    @Mock
    private AppUserDao appUserDao;

    @Mock
    private RoleDao roleDao;

    @Mock
    private DepartmentDao departmentDao;

    @Mock
    private PasswordEncoder passwordEncoder;

    private AdminUserServiceImpl service;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(Instant.parse("2026-12-08T10:00:00Z"), ZoneOffset.UTC);
        service = new AdminUserServiceImpl(appUserDao, roleDao, departmentDao, passwordEncoder, clock);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(
                        "admin", null, List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void createUser_encodesPasswordAndAssignsRoles() {
        Role techRole = new Role("TECHNICIAN", "Kỹ thuật viên");
        techRole.setId(3L);
        Department dept = new Department();
        dept.setId(1L);

        when(appUserDao.findByUsername("ktv_moi")).thenReturn(Optional.empty());
        when(departmentDao.findById(1L)).thenReturn(Optional.of(dept));
        when(roleDao.findByCode("TECHNICIAN")).thenReturn(Optional.of(techRole));
        when(passwordEncoder.encode("secret123")).thenReturn("$2a$encoded");
        when(appUserDao.save(any(AppUser.class))).thenAnswer(inv -> {
            AppUser u = inv.getArgument(0);
            u.setId(99L);
            return u;
        });

        AdminUserResponse res = service.createUser(new AdminUserCreateRequest(
                "KTV_Moi", "secret123", "KTV Nguyễn Văn Mới", "ktvmoi@vr-ris.local",
                1L, List.of("TECHNICIAN"), true));

        assertThat(res.id()).isEqualTo(99L);
        assertThat(res.username()).isEqualTo("ktv_moi");
        assertThat(res.roles()).containsExactly("TECHNICIAN");
        assertThat(res.isActive()).isTrue();
        verify(passwordEncoder).encode("secret123");
    }

    @Test
    void createUser_rejectsDuplicateUsername() {
        AppUser existing = new AppUser();
        existing.setId(1L);
        existing.setUsername("admin");
        when(appUserDao.findByUsername("admin")).thenReturn(Optional.of(existing));

        assertThatThrownBy(() -> service.createUser(new AdminUserCreateRequest(
                "admin", "12345678", "Dup Admin", null, null, List.of("ADMIN"), true)))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(api.getCode()).isEqualTo("USER_DUPLICATE_USERNAME");
                });
    }

    @Test
    void updateUser_blocksSelfDeactivation() {
        Role adminRole = new Role("ADMIN", "Quản trị");
        AppUser self = new AppUser();
        self.setId(1L);
        self.setUsername("admin");
        self.setFullName("Quản trị viên");
        self.setIsActive(true);
        self.setRoles(Set.of(adminRole));

        when(appUserDao.findById(1L)).thenReturn(Optional.of(self));

        assertThatThrownBy(() -> service.updateUser(1L, new AdminUserUpdateRequest(
                null, null, null, null, null, false)))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(api.getCode()).isEqualTo("ADMIN_SELF_LOCK_FORBIDDEN");
                });
    }

    @Test
    void updateUser_blocksDeactivatingLastActiveAdmin() {
        Role adminRole = new Role("ADMIN", "Quản trị");
        AppUser otherAdmin = new AppUser();
        otherAdmin.setId(2L);
        otherAdmin.setUsername("admin2");
        otherAdmin.setFullName("Admin Hai");
        otherAdmin.setIsActive(true);
        otherAdmin.setRoles(Set.of(adminRole));

        when(appUserDao.findById(2L)).thenReturn(Optional.of(otherAdmin));
        when(appUserDao.findAllOrdered()).thenReturn(List.of(otherAdmin));

        assertThatThrownBy(() -> service.updateUser(2L, new AdminUserUpdateRequest(
                null, null, null, null, null, false)))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(api.getCode()).isEqualTo("LAST_ADMIN_PROTECTED");
                });
    }

    @Test
    void resetPassword_updatesEncodedPasswordHash() {
        AppUser target = new AppUser();
        target.setId(3L);
        target.setUsername("ktv");
        target.setPasswordHash("old");

        when(appUserDao.findById(3L)).thenReturn(Optional.of(target));
        when(passwordEncoder.encode("newpass99")).thenReturn("$2a$new");

        service.resetPassword(3L, new AdminPasswordResetRequest("newpass99"));

        assertThat(target.getPasswordHash()).isEqualTo("$2a$new");
        verify(appUserDao).save(target);
    }

    @Test
    void updateUser_blocksSelfRoleChange() {
        Role adminRole = new Role("ADMIN", "Quản trị");
        AppUser self = new AppUser();
        self.setId(1L);
        self.setUsername("admin");
        self.setFullName("Quản trị viên");
        self.setIsActive(true);
        self.setRoles(Set.of(adminRole));

        when(appUserDao.findById(1L)).thenReturn(Optional.of(self));
        when(roleDao.findByCode("ADMIN")).thenReturn(Optional.of(adminRole));
        when(roleDao.findByCode("RADIOLOGIST")).thenReturn(Optional.of(new Role("RADIOLOGIST", "BS CĐHA")));

        assertThatThrownBy(() -> service.updateUser(1L, new AdminUserUpdateRequest(
                null, null, null, null, List.of("ADMIN", "RADIOLOGIST"), null)))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(api.getCode()).isEqualTo("ADMIN_SELF_ROLE_CHANGE_FORBIDDEN");
                });
        verify(appUserDao, never()).save(any());
    }

    @Test
    void updateUser_allowsResendingOwnUnchangedRoles() {
        Role adminRole = new Role("ADMIN", "Quản trị");
        AppUser self = new AppUser();
        self.setId(1L);
        self.setUsername("admin");
        self.setFullName("Quản trị viên");
        self.setIsActive(true);
        self.setRoles(Set.of(adminRole));

        when(appUserDao.findById(1L)).thenReturn(Optional.of(self));
        when(roleDao.findByCode("ADMIN")).thenReturn(Optional.of(adminRole));
        when(appUserDao.save(any(AppUser.class))).thenAnswer(inv -> inv.getArgument(0));

        AdminUserResponse res = service.updateUser(1L, new AdminUserUpdateRequest(
                "Quản trị viên (đổi tên)", null, null, null, List.of("ADMIN"), null));

        assertThat(res.fullName()).isEqualTo("Quản trị viên (đổi tên)");
    }

    @Test
    void updateUser_allowsChangingAnotherUsersRoles() {
        Role techRole = new Role("TECHNICIAN", "KTV");
        Role radRole = new Role("RADIOLOGIST", "BS CĐHA");
        AppUser other = new AppUser();
        other.setId(3L);
        other.setUsername("ktv");
        other.setFullName("KTV");
        other.setIsActive(true);
        other.setRoles(Set.of(techRole));

        when(appUserDao.findById(3L)).thenReturn(Optional.of(other));
        when(roleDao.findByCode("RADIOLOGIST")).thenReturn(Optional.of(radRole));
        when(appUserDao.save(any(AppUser.class))).thenAnswer(inv -> inv.getArgument(0));

        AdminUserResponse res = service.updateUser(3L, new AdminUserUpdateRequest(
                null, null, null, null, List.of("RADIOLOGIST"), null));

        assertThat(res.roles()).containsExactly("RADIOLOGIST");
    }

    @Test
    void passwordRequests_requireAtLeastEightCharacters() {
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            Validator validator = factory.getValidator();
            assertThat(validator.validate(new AdminPasswordResetRequest("1234567"))).hasSize(1);
            assertThat(validator.validate(new AdminPasswordResetRequest("12345678"))).isEmpty();
            assertThat(validator.validate(new AdminUserCreateRequest(
                    "ktvmoi", "1234567", "KTV Mới", null, null, List.of("TECHNICIAN"), true))).hasSize(1);
            assertThat(validator.validate(new AdminUserCreateRequest(
                    "ktvmoi", "12345678", "KTV Mới", null, null, List.of("TECHNICIAN"), true))).isEmpty();
        }
    }
}
