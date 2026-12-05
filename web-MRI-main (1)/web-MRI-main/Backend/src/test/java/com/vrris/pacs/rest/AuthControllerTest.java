package com.vrris.pacs.rest;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.RoleDao;
import com.vrris.pacs.dto.request.LoginRequest;
import com.vrris.pacs.enu.DepartmentType;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Role;
import com.vrris.pacs.security.JwtService;
import com.vrris.pacs.support.AbstractIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Transactional
class AuthControllerTest extends AbstractIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserDao appUserDao;

    @Autowired
    private RoleDao roleDao;

    @Autowired
    private DepartmentDao departmentDao;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private ObjectMapper objectMapper;

    @Value("${app.security.jwt.secret}")
    private String jwtSecret;

    private Long departmentId;

    @BeforeEach
    void seedUsersAndRoles() {
        Department dept = new Department();
        dept.setCode("K01_AUTH");
        dept.setName("Khoa CDHA Auth");
        dept.setType(DepartmentType.KHOA);
        dept.setSortOrder(1);
        dept.setIsActive(true);
        departmentId = departmentDao.save(dept).getId();

        Role adminRole = getOrCreateRole("ADMIN", "Quản trị viên");
        Role clinicianRole = getOrCreateRole("CLINICIAN", "BS Lâm sàng");
        Role technicianRole = getOrCreateRole("TECHNICIAN", "Kỹ thuật viên");
        Role radiologistRole = getOrCreateRole("RADIOLOGIST", "BS CĐHA");
        Role approverRole = getOrCreateRole("APPROVER", "BS Duyệt");

        createUserIfAbsent("admin", "Quản trị viên (demo)", "admin@vr-ris.local", departmentId, Set.of(adminRole));
        createUserIfAbsent("bslamsang", "BS. Lâm Sàng (demo)", "bslamsang@vr-ris.local", departmentId, Set.of(clinicianRole));
        createUserIfAbsent("ktv", "KTV. Kỹ Thuật (demo)", "ktv@vr-ris.local", departmentId, Set.of(technicianRole));
        createUserIfAbsent("bscdha", "BS. CĐHA (demo)", "bscdha@vr-ris.local", departmentId, Set.of(radiologistRole));
        createUserIfAbsent("bsduyet", "BS. Duyệt (demo)", "bsduyet@vr-ris.local", departmentId, Set.of(approverRole));
        createUserIfAbsent("bscdha2", "BS. CĐHA Hai (demo)", "bscdha2@vr-ris.local", departmentId, Set.of(radiologistRole));
        createUserIfAbsent("bsduyet2", "BS. Duyệt Hai (demo)", "bsduyet2@vr-ris.local", departmentId, Set.of(approverRole));
    }

    private Role getOrCreateRole(String code, String name) {
        return roleDao.findByCode(code).orElseGet(() -> {
            Role r = new Role(code, name);
            return roleDao.save(r);
        });
    }

    private void createUserIfAbsent(String username, String fullName, String email, Long deptId, Set<Role> roles) {
        if (appUserDao.findByUsername(username).isEmpty()) {
            AppUser u = new AppUser();
            u.setUsername(username);
            u.setPasswordHash(passwordEncoder.encode("123456"));
            u.setFullName(fullName);
            u.setEmail(email);
            u.setDepartmentId(deptId);
            u.setIsActive(true);
            u.setCreatedAt(LocalDateTime.now());
            u.setRoles(roles);
            appUserDao.save(u);
        }
    }

    @Test
    void dang_nhap_admin_thanh_cong() throws Exception {
        LoginRequest req = new LoginRequest("admin", "123456");

        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.access_token", notNullValue()))
                .andExpect(jsonPath("$.token_type").value("Bearer"))
                .andExpect(jsonPath("$.expires_in").value(jwtService.getExpirationSeconds()))
                .andExpect(jsonPath("$.user.username").value("admin"))
                .andExpect(jsonPath("$.user.full_name").value("Quản trị viên (demo)"))
                .andExpect(jsonPath("$.user.roles", hasItem("ADMIN")));
    }

    @Test
    void dang_nhap_7_tai_khoan_demo_thanh_cong_dung_vai_tro() throws Exception {
        Map<String, String> expectedRoles = Map.of(
                "admin", "ADMIN",
                "bslamsang", "CLINICIAN",
                "ktv", "TECHNICIAN",
                "bscdha", "RADIOLOGIST",
                "bsduyet", "APPROVER",
                "bscdha2", "RADIOLOGIST",
                "bsduyet2", "APPROVER"
        );

        for (Map.Entry<String, String> entry : expectedRoles.entrySet()) {
            LoginRequest req = new LoginRequest(entry.getKey(), "123456");
            mockMvc.perform(post("/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(req)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.user.username").value(entry.getKey()))
                    .andExpect(jsonPath("$.user.roles", hasItem(entry.getValue())));
        }
    }

    @Test
    void sai_mat_khau_tra_ve_401() throws Exception {
        LoginRequest req = new LoginRequest("admin", "wrong_pw");

        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.message").value("Tên đăng nhập hoặc mật khẩu không đúng"));
    }

    @Test
    void tai_khoan_khong_ton_tai_tra_ve_cung_cau_401() throws Exception {
        LoginRequest req = new LoginRequest("user_khong_ton_tai", "123456");

        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.message").value("Tên đăng nhập hoặc mật khẩu không đúng"));
    }

    @Test
    void khoa_tai_khoan_sau_5_lan_sai_lien_tiep() throws Exception {
        String testUser = "test_lockout_user";
        createUserIfAbsent(testUser, "Test Lockout", "lock@vr-ris.local", departmentId, Set.of(getOrCreateRole("ADMIN", "Admin")));

        // 5 lần sai liên tiếp
        for (int i = 0; i < 5; i++) {
            mockMvc.perform(post("/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(new LoginRequest(testUser, "wrong"))))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.message").value("Tên đăng nhập hoặc mật khẩu không đúng"));
        }

        // Lần thứ 6 với mật khẩu ĐÚNG -> vẫn bị từ chối 401 do bị khóa 15 phút
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest(testUser, "123456"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Tên đăng nhập hoặc mật khẩu không đúng"));
    }

    @Test
    void dang_nhap_thieu_truong_tra_ve_400() throws Exception {
        LoginRequest req = new LoginRequest("", "");

        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void auth_me_voi_token_hop_le() throws Exception {
        String token = jwtService.generateToken(idOf("admin"), "admin", List.of("ADMIN"));

        mockMvc.perform(get("/auth/me")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("admin"))
                .andExpect(jsonPath("$.roles", hasItem("ADMIN")));
    }

    /** "Xong khi" cua IN-13: dang nhap admin lay token that, goi /auth/me ra dung vai tro. */
    @Test
    void dang_nhap_admin_roi_dung_token_goi_auth_me_ra_dung_vai_tro() throws Exception {
        String json = mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest("admin", "123456"))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String token = objectMapper.readTree(json).get("access_token").asText();

        mockMvc.perform(get("/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("admin"))
                .andExpect(jsonPath("$.roles", hasItem("ADMIN")));
    }

    /** RBAC-02: token dung chu ky nhung het han -> 401. */
    @Test
    void auth_me_token_het_han_tra_ve_401() throws Exception {
        JwtService expiredIssuer = new JwtService(jwtSecret, -1);
        String token = expiredIssuer.generateToken(idOf("admin"), "admin", List.of("ADMIN"));

        mockMvc.perform(get("/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    /** Tra DB moi request: khoa tai khoan (is_active = 0) co hieu luc ngay, khong cho token het han. */
    @Test
    void token_cua_tai_khoan_da_khoa_tra_ve_401() throws Exception {
        AppUser ktv = appUserDao.findByUsername("ktv").orElseThrow();
        String token = jwtService.generateToken(ktv.getId(), "ktv", List.of("TECHNICIAN"));
        ktv.setIsActive(false);
        appUserDao.save(ktv);

        mockMvc.perform(get("/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isUnauthorized());
    }

    /** Vai tro lay tu user_role, KHONG tin claim "roles": token tu khai ADMIN cua bslamsang van bi 403. */
    @Test
    void vai_tro_lay_tu_db_khong_tin_claim_roles_trong_token() throws Exception {
        String forged = jwtService.generateToken(idOf("bslamsang"), "bslamsang", List.of("ADMIN"));

        mockMvc.perform(get("/audit-logs").header(HttpHeaders.AUTHORIZATION, "Bearer " + forged))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + forged))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roles", hasItem("CLINICIAN")));
    }

    private Long idOf(String username) {
        return appUserDao.findByUsername(username).orElseThrow().getId();
    }

    @Test
    void auth_me_khong_co_token_tra_ve_401() throws Exception {
        mockMvc.perform(get("/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    void auth_me_token_sai_chu_ky_tra_ve_401() throws Exception {
        mockMvc.perform(get("/auth/me")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer invalid.jwt.token.here"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    void logout_thanh_cong_tra_ve_204() throws Exception {
        String token = jwtService.generateToken(idOf("admin"), "admin", List.of("ADMIN"));

        mockMvc.perform(post("/auth/logout")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isNoContent());
    }

    @Test
    void logout_khong_token_tra_ve_401() throws Exception {
        mockMvc.perform(post("/auth/logout"))
                .andExpect(status().isUnauthorized());
    }
}
