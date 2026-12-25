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
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Phủ các nhánh lọc danh sách, kiểm tra đầu vào và chặn tự khóa của AdminUserServiceImpl. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class AdminUserServiceImplBranchTest {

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
        loginAs("admin");
        when(appUserDao.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(departmentDao.findById(anyLong())).thenReturn(Optional.empty());
        when(passwordEncoder.encode(anyString())).thenAnswer(inv -> "ENC(" + inv.getArgument(0) + ")");
        for (String code : List.of("ADMIN", "TECHNICIAN", "RADIOLOGIST", "APPROVER")) {
            when(roleDao.findByCode(code)).thenReturn(Optional.of(role(code)));
        }
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private static void loginAs(String username) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(
                        username, null, List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));
    }

    private static Role role(String code) {
        return new Role(code, code);
    }

    private static AppUser user(long id, String username, boolean active, Long deptId, String... roles) {
        AppUser u = new AppUser();
        u.setId(id);
        u.setUsername(username);
        u.setFullName("Ho Ten " + username);
        u.setEmail(username + "@vrris.test");
        u.setDepartmentId(deptId);
        u.setIsActive(active);
        u.setCreatedAt(LocalDateTime.of(2026, 1, 1, 0, 0));
        Set<Role> set = new HashSet<>();
        Arrays.stream(roles).map(AdminUserServiceImplBranchTest::role).forEach(set::add);
        u.setRoles(set);
        return u;
    }

    private static void assertApi(ThrowingCallable call, HttpStatus status, String code) {
        assertThatThrownBy(call)
                .isInstanceOf(ApiException.class)
                .satisfies(e -> {
                    ApiException ex = (ApiException) e;
                    assertThat(ex.getStatus()).isEqualTo(status);
                    assertThat(ex.getCode()).isEqualTo(code);
                });
    }

    /* ------------------------------------------------------------ listUsers */

    @Test
    void liet_ke_khong_loc_tra_tat_ca_va_sap_xep_vai_tro() {
        AppUser a = user(1L, "admin", true, 1L, "TECHNICIAN", "ADMIN");
        AppUser b = user(2L, "ktv01", false, 2L, "TECHNICIAN");
        when(appUserDao.findAllOrdered()).thenReturn(List.of(a, b));

        List<AdminUserResponse> result = service.listUsers(null, "  ", null, null);

        assertThat(result).extracting(AdminUserResponse::username).containsExactly("admin", "ktv01");
        assertThat(result.get(0).roles()).containsExactly("ADMIN", "TECHNICIAN");
    }

    @Test
    void liet_ke_loc_theo_trang_thai_khoa_vai_tro_va_tu_khoa() {
        AppUser a = user(1L, "admin", true, 1L, "ADMIN");
        AppUser b = user(2L, "ktv01", false, 2L, "TECHNICIAN");
        AppUser c = user(3L, "bscdha", true, 2L, "RADIOLOGIST");
        AppUser d = user(4L, "ktv02", true, 2L, "TECHNICIAN");
        d.setFullName(null);
        d.setEmail(null);
        AppUser e = user(5L, "ktv03", true, 2L, "TECHNICIAN");
        e.setUsername("x03");
        e.setFullName("Nguyen Ky Thuat");
        e.setEmail(null);
        AppUser f = user(6L, "ktv04", true, 2L, "TECHNICIAN");
        f.setUsername("x04");
        f.setFullName("Khac");
        f.setEmail("ktv@vrris.test");
        when(appUserDao.findAllOrdered()).thenReturn(List.of(a, b, c, d, e, f));

        assertThat(service.listUsers(null, null, null, Boolean.FALSE))
                .extracting(AdminUserResponse::username).containsExactly("ktv01");
        assertThat(service.listUsers(null, null, 1L, null))
                .extracting(AdminUserResponse::username).containsExactly("admin");
        assertThat(service.listUsers(null, "radiologist", null, null))
                .extracting(AdminUserResponse::username).containsExactly("bscdha");
        assertThat(service.listUsers("  KTV ", "technician", 2L, Boolean.TRUE))
                .extracting(AdminUserResponse::username).containsExactly("ktv02", "x04");
        assertThat(service.listUsers("ky thuat", null, null, null))
                .extracting(AdminUserResponse::username).containsExactly("x03");
    }

    /* ----------------------------------------------------------- createUser */

    @Test
    void tao_tai_khoan_ten_dang_nhap_sai_dinh_dang_tra_400() {
        assertApi(() -> service.createUser(new AdminUserCreateRequest(
                        "   ", "matkhau123", "Ten", null, null, List.of("TECHNICIAN"), null)),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
        assertApi(() -> service.createUser(new AdminUserCreateRequest(
                        "a b", "matkhau123", "Ten", null, null, List.of("TECHNICIAN"), null)),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
        verify(appUserDao, never()).save(any());
    }

    @Test
    void tao_tai_khoan_khoa_khong_ton_tai_tra_422() {
        when(appUserDao.findByUsername("ktv09")).thenReturn(Optional.empty());

        assertApi(() -> service.createUser(new AdminUserCreateRequest(
                        "KTV09", "matkhau123", "Ten", null, 99L, List.of("TECHNICIAN"), null)),
                HttpStatus.UNPROCESSABLE_ENTITY, "USER_DEPARTMENT_NOT_FOUND");
    }

    @Test
    void tao_tai_khoan_khong_co_vai_tro_tra_400() {
        when(appUserDao.findByUsername(anyString())).thenReturn(Optional.empty());

        assertApi(() -> service.createUser(new AdminUserCreateRequest(
                        "ktv09", "matkhau123", "Ten", null, null, List.of(), null)),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
        assertApi(() -> service.createUser(new AdminUserCreateRequest(
                        "ktv09", "matkhau123", "Ten", null, null, null, null)),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
    }

    @Test
    void tao_tai_khoan_ma_vai_tro_rong_hoac_sai_tra_400() {
        when(appUserDao.findByUsername(anyString())).thenReturn(Optional.empty());

        assertApi(() -> service.createUser(new AdminUserCreateRequest(
                        "ktv09", "matkhau123", "Ten", null, null, Arrays.asList((String) null), null)),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
        assertApi(() -> service.createUser(new AdminUserCreateRequest(
                        "ktv09", "matkhau123", "Ten", null, null, List.of(" "), null)),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
        assertApi(() -> service.createUser(new AdminUserCreateRequest(
                        "ktv09", "matkhau123", "Ten", null, null, List.of("BAC_SI"), null)),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
    }

    @Test
    void tao_tai_khoan_vai_tro_chua_co_trong_csdl_tra_422() {
        when(appUserDao.findByUsername(anyString())).thenReturn(Optional.empty());
        when(roleDao.findByCode("CLINICIAN")).thenReturn(Optional.empty());

        assertApi(() -> service.createUser(new AdminUserCreateRequest(
                        "ktv09", "matkhau123", "Ten", null, null, List.of("clinician"), null)),
                HttpStatus.UNPROCESSABLE_ENTITY, "ROLE_NOT_FOUND");
    }

    @Test
    void tao_tai_khoan_co_khoa_email_rong_va_ngung_hoat_dong() {
        when(appUserDao.findByUsername("bs.moi")).thenReturn(Optional.empty());
        when(departmentDao.findById(2L)).thenReturn(Optional.of(new Department()));

        AdminUserResponse r = service.createUser(new AdminUserCreateRequest(
                " Bs.Moi ", "matkhau123", "  Bac Si Moi ", "  ", 2L, List.of(" radiologist "), Boolean.FALSE));

        assertThat(r.username()).isEqualTo("bs.moi");
        assertThat(r.fullName()).isEqualTo("Bac Si Moi");
        assertThat(r.email()).isNull();
        assertThat(r.departmentId()).isEqualTo(2L);
        assertThat(r.isActive()).isFalse();
        assertThat(r.roles()).containsExactly("RADIOLOGIST");
        assertThat(r.createdAt()).isEqualTo(LocalDateTime.of(2026, 12, 8, 10, 0));
    }

    /* ----------------------------------------------------------- updateUser */

    @Test
    void sua_tai_khoan_khong_ton_tai_tra_404() {
        when(appUserDao.findById(1L)).thenReturn(Optional.empty());

        assertApi(() -> service.updateUser(1L, new AdminUserUpdateRequest(null, null, null, null, null, null)),
                HttpStatus.NOT_FOUND, "USER_NOT_FOUND");
    }

    @Test
    void tu_go_vai_tro_admin_cua_chinh_minh_tra_409() {
        AppUser me = user(1L, "admin", true, null, "ADMIN");
        when(appUserDao.findById(1L)).thenReturn(Optional.of(me));

        assertApi(() -> service.updateUser(1L,
                        new AdminUserUpdateRequest(null, null, null, null, List.of("TECHNICIAN"), null)),
                HttpStatus.CONFLICT, "ADMIN_SELF_LOCK_FORBIDDEN");
    }

    @Test
    void admin_tu_sua_ho_ten_khong_doi_vai_tro_duoc_phep() {
        AppUser me = user(1L, "admin", true, null, "ADMIN");
        when(appUserDao.findById(1L)).thenReturn(Optional.of(me));

        AdminUserResponse r = service.updateUser(1L,
                new AdminUserUpdateRequest(" Quan Tri ", null, null, null, null, Boolean.TRUE));

        assertThat(r.fullName()).isEqualTo("Quan Tri");
        assertThat(r.isActive()).isTrue();
        assertThat(r.roles()).containsExactly("ADMIN");
    }

    @Test
    void go_admin_cua_admin_khac_khi_con_admin_khac_hoat_dong() {
        AppUser other = user(2L, "admin2", true, null, "ADMIN");
        AppUser me = user(1L, "admin", true, null, "ADMIN");
        AppUser inactiveAdmin = user(3L, "admin3", false, null, "ADMIN");
        AppUser tech = user(4L, "ktv", true, null, "TECHNICIAN");
        when(appUserDao.findById(2L)).thenReturn(Optional.of(other));
        when(appUserDao.findAllOrdered()).thenReturn(List.of(me, other, inactiveAdmin, tech));

        AdminUserResponse r = service.updateUser(2L,
                new AdminUserUpdateRequest(null, null, null, null, List.of("TECHNICIAN"), null));

        assertThat(r.roles()).containsExactly("TECHNICIAN");
        assertThat(r.isActive()).isTrue();
    }

    @Test
    void khoa_admin_ngung_hoat_dong_khong_kiem_admin_cuoi() {
        AppUser other = user(2L, "admin2", false, null, "ADMIN");
        when(appUserDao.findById(2L)).thenReturn(Optional.of(other));

        AdminUserResponse r = service.updateUser(2L,
                new AdminUserUpdateRequest(null, null, null, null, null, Boolean.FALSE));

        assertThat(r.isActive()).isFalse();
        verify(appUserDao, never()).findAllOrdered();
    }

    @Test
    void sua_tai_khoan_ho_ten_rong_tra_400() {
        AppUser u = user(5L, "ktv01", true, null, "TECHNICIAN");
        when(appUserDao.findById(5L)).thenReturn(Optional.of(u));

        assertApi(() -> service.updateUser(5L, new AdminUserUpdateRequest("  ", null, null, null, null, null)),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
    }

    @Test
    void sua_tai_khoan_doi_khoa_khong_ton_tai_tra_422() {
        AppUser u = user(5L, "ktv01", true, null, "TECHNICIAN");
        when(appUserDao.findById(5L)).thenReturn(Optional.of(u));

        assertApi(() -> service.updateUser(5L, new AdminUserUpdateRequest(null, null, 99L, Boolean.FALSE, null, null)),
                HttpStatus.UNPROCESSABLE_ENTITY, "USER_DEPARTMENT_NOT_FOUND");
    }

    @Test
    void sua_tai_khoan_cap_nhat_email_khoa_va_vai_tro() {
        AppUser u = user(5L, "ktv01", true, 1L, "TECHNICIAN");
        when(appUserDao.findById(5L)).thenReturn(Optional.of(u));
        when(departmentDao.findById(3L)).thenReturn(Optional.of(new Department()));

        AdminUserResponse r = service.updateUser(5L, new AdminUserUpdateRequest(
                null, " ", 3L, null, List.of("TECHNICIAN", "RADIOLOGIST"), Boolean.FALSE));

        assertThat(r.email()).isNull();
        assertThat(r.departmentId()).isEqualTo(3L);
        assertThat(r.roles()).containsExactly("RADIOLOGIST", "TECHNICIAN");
        assertThat(r.isActive()).isFalse();
        assertThat(r.fullName()).isEqualTo("Ho Ten ktv01");
    }

    @Test
    void sua_tai_khoan_xoa_khoa() {
        AppUser u = user(5L, "ktv01", true, 1L, "TECHNICIAN");
        when(appUserDao.findById(5L)).thenReturn(Optional.of(u));

        AdminUserResponse r = service.updateUser(5L, new AdminUserUpdateRequest(
                null, "moi@vrris.test", 3L, Boolean.TRUE, null, null));

        assertThat(r.departmentId()).isNull();
        assertThat(r.email()).isEqualTo("moi@vrris.test");
        assertThat(r.isActive()).isTrue();
        assertThat(r.roles()).containsExactly("TECHNICIAN");
    }

    @Test
    void sua_tai_khoan_khong_co_nguoi_dang_nhap_dung_system() {
        SecurityContextHolder.clearContext();
        AppUser u = user(5L, "system", true, null, "TECHNICIAN");
        when(appUserDao.findById(5L)).thenReturn(Optional.of(u));

        assertApi(() -> service.updateUser(5L, new AdminUserUpdateRequest(null, null, null, null, null, null)),
                HttpStatus.CONFLICT, "ADMIN_SELF_LOCK_FORBIDDEN");
    }

    @Test
    void sua_tai_khoan_nguoi_dung_inactive_giu_trang_thai_khi_khong_truyen() {
        AppUser u = user(5L, "ktv01", false, null, "TECHNICIAN");
        when(appUserDao.findById(5L)).thenReturn(Optional.of(u));

        AdminUserResponse r = service.updateUser(5L, new AdminUserUpdateRequest(null, null, null, null, null, null));

        assertThat(r.isActive()).isFalse();
    }

    /* -------------------------------------------------------- resetPassword */

    @Test
    void dat_lai_mat_khau_tai_khoan_khong_ton_tai_tra_404() {
        when(appUserDao.findById(9L)).thenReturn(Optional.empty());

        assertApi(() -> service.resetPassword(9L, new AdminPasswordResetRequest("matkhau123")),
                HttpStatus.NOT_FOUND, "USER_NOT_FOUND");
        verify(passwordEncoder, never()).encode(anyString());
    }
}
