package com.vrris.pacs.audit;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.security.JwtService;
import com.vrris.pacs.support.AbstractIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Test audit KHÔNG dùng @Transactional (khác mọi test controller khác): mỗi request chạy transaction
 * thật của service và COMMIT thật, giống production. Mục đích:
 * <ul>
 *   <li>kiểm audit_log vẫn ghi được khi method @Audited đặt @Transactional(readOnly = true)
 *       (MySQL + Connector/J đặt connection read-only -> INSERT có thể bị từ chối) - test
 *       @Transactional của lớp khác không phát hiện được vì transaction ngoài của test là read-write;</li>
 *   <li>kiểm đăng nhập sai / bị từ chối quyền ở tầng service vẫn để lại dòng audit (transaction riêng,
 *       không bị rollback cùng exception).</li>
 * </ul>
 * Dữ liệu được commit thật nên @AfterEach tự xóa, để không làm bẩn các lớp test khác dùng chung container.
 */
class AuditLogCommittedTransactionTest extends AbstractIntegrationTest {

    private static final String USERNAME = "audit_tx_user";
    private static final String PASSWORD = "Audit@123";
    private static final String PATIENT_CODE = "AUDITTX0001";
    /** Tài khoản dùng riêng cho nhánh bị @PreAuthorize chặn ở controller (RBAC-14). */
    private static final String PREAUTHORIZE_USERNAME = "preauth_audit_tx";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private ObjectMapper objectMapper;

    private Long userId;
    private Long patientId;

    @BeforeEach
    void seed() {
        cleanup();
        jdbcTemplate.update(
                "INSERT INTO app_user (username, password_hash, full_name, is_active) VALUES (?, ?, ?, 1)",
                USERNAME, passwordEncoder.encode(PASSWORD), "Nguoi dung audit tx");
        userId = jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = ?", Long.class, USERNAME);
        jdbcTemplate.update(
                "INSERT INTO patient (patient_code, full_name) VALUES (?, ?)", PATIENT_CODE, "Benh nhan audit tx");
        patientId = jdbcTemplate.queryForObject("SELECT id FROM patient WHERE patient_code = ?", Long.class, PATIENT_CODE);
    }

    @AfterEach
    void cleanup() {
        jdbcTemplate.update("DELETE FROM audit_log WHERE actor_username IN (?, ?, ?, ?, ?)",
                USERNAME, "khong_ton_tai_audit_tx", "admin_audit_tx", "clinician_audit_tx",
                PREAUTHORIZE_USERNAME);
        jdbcTemplate.update("DELETE FROM user_role WHERE user_id IN (SELECT id FROM app_user WHERE username = ?)", USERNAME);
        jdbcTemplate.update("DELETE FROM app_user WHERE username = ?", USERNAME);
        jdbcTemplate.update("DELETE FROM patient WHERE patient_code = ?", PATIENT_CODE);
    }

    @Test
    void login_thanh_cong_ghi_audit_LOGIN_du_method_la_readOnly() throws Exception {
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + USERNAME + "\",\"password\":\"" + PASSWORD + "\"}"))
                .andExpect(status().isOk());

        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'LOGIN' AND actor_username = ? AND entity_id = ?",
                Integer.class, USERNAME, userId);
        assertThat(count).isEqualTo(1);
    }

    @Test
    void get_patient_readOnly_ghi_audit_READ_kem_patient_id() throws Exception {
        String token = jwtService.generateToken("admin_audit_tx", List.of("ADMIN"));
        mockMvc.perform(get("/patients/" + patientId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isOk());

        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'READ' AND entity_type = 'PATIENT' "
                        + "AND actor_username = 'admin_audit_tx' AND patient_id = ? AND entity_id = ?",
                Integer.class, patientId, patientId);
        assertThat(count).isEqualTo(1);
    }

    /** S-17: sơ đồ buồng/giường trả tên, mã bệnh nhân đang nằm nên mỗi lần xem phải để lại một dòng audit. */
    @Test
    void xem_so_do_buong_giuong_ghi_audit_READ_BED_ASSIGNMENT() throws Exception {
        String token = jwtService.generateToken("admin_audit_tx", List.of("ADMIN"));
        mockMvc.perform(get("/admin/rooms").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isOk());

        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'READ' AND entity_type = 'BED_ASSIGNMENT' "
                        + "AND actor_username = 'admin_audit_tx'",
                Integer.class);
        assertThat(count).isEqualTo(1);
    }

    @Test
    void login_sai_mat_khau_van_de_lai_audit_LOGIN_FAILED() throws Exception {
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + USERNAME + "\",\"password\":\"sai-mat-khau\"}"))
                .andExpect(status().isUnauthorized());

        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'LOGIN_FAILED' AND actor_username = ? "
                        + "AND actor_user_id IS NULL",
                Integer.class, USERNAME);
        assertThat(count).isEqualTo(1);
    }

    /**
     * Service từ chối 403 (CLINICIAN sửa trường định danh): transaction nghiệp vụ rollback, nhưng dòng
     * ACCESS_DENIED vẫn còn (ghi REQUIRES_NEW) - và dữ liệu bệnh nhân không bị sửa.
     */
    @Test
    void service_tu_choi_403_van_de_lai_audit_ACCESS_DENIED_va_khong_sua_du_lieu() throws Exception {
        String token = jwtService.generateToken("clinician_audit_tx", List.of("CLINICIAN"));
        mockMvc.perform(patch("/patients/" + patientId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"full_name\":\"Ten moi\"}"))
                .andExpect(status().isForbidden());

        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'ACCESS_DENIED' AND entity_type = 'PATIENT' "
                        + "AND actor_username = 'clinician_audit_tx' AND patient_id = ? AND entity_id = ?",
                Integer.class, patientId, patientId);
        assertThat(count).isEqualTo(1);
        String fullName = jdbcTemplate.queryForObject("SELECT full_name FROM patient WHERE id = ?", String.class, patientId);
        assertThat(fullName).isEqualTo("Benh nhan audit tx");
    }

    /** Form FE gửi lại họ tên KHÔNG đổi kèm SĐT mới - CLINICIAN không được bị chặn 403 (chỉ chặn khi đổi thật). */
    @Test
    void clinician_gui_lai_ho_ten_khong_doi_kem_sdt_moi_thanh_cong_va_ghi_audit_UPDATE_kem_patient_id() throws Exception {
        String token = jwtService.generateToken("clinician_audit_tx", List.of("CLINICIAN"));
        mockMvc.perform(patch("/patients/" + patientId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"full_name\":\"Benh nhan audit tx\",\"phone\":\"0900000123\"}"))
                .andExpect(status().isOk());

        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'UPDATE' AND entity_type = 'PATIENT' "
                        + "AND actor_username = 'clinician_audit_tx' AND patient_id = ?",
                Integer.class, patientId);
        assertThat(count).isEqualTo(1);
    }

    @Test
    void login_username_khong_ton_tai_van_de_lai_audit_LOGIN_FAILED() throws Exception {
        mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"khong_ton_tai_audit_tx\",\"password\":\"x\"}"))
                .andExpect(status().isUnauthorized());

        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'LOGIN_FAILED' AND actor_username = ?",
                Integer.class, "khong_ton_tai_audit_tx");
        assertThat(count).isEqualTo(1);
    }

    /**
     * RBAC-14 / IN-15: 403 do @PreAuthorize chặn ngay ở CONTROLLER cũng phải để lại audit_log.
     *
     * Khác với test ở trên (403 ném từ tầng service, đi qua AuditLogAspect), trường hợp này dừng
     * trước khi vào service nên aspect không thấy. Trước 2026-12-07 nó không ghi gì cả - chính
     * javadoc của AuditLogAspect từng gọi đây là "nợ kỹ thuật đã biết". Nay
     * GlobalExceptionHandler phát AccessDeniedAuditEvent và AccessDeniedAuditListener ghi dòng
     * audit_log, nên test này phải thấy đúng một dòng.
     *
     * Chọn GET /audit-logs vì nó là endpoint chỉ ADMIN gọi được (@PreAuthorize(ADMIN_ROLE)),
     * giống hệt kịch bản RBAC-07 trong doc/06 mục 8.
     */
    @Test
    void preauthorize_tu_choi_403_o_controller_van_de_lai_audit_ACCESS_DENIED() throws Exception {
        String token = jwtService.generateToken(PREAUTHORIZE_USERNAME, List.of("CLINICIAN"));
        mockMvc.perform(get("/audit-logs").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isForbidden());

        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'ACCESS_DENIED' AND actor_username = ?",
                Integer.class, PREAUTHORIZE_USERNAME);
        assertThat(count).isEqualTo(1);

        // Dòng audit phải nói rõ endpoint nào bị từ chối, không chỉ ghi "có ai đó bị từ chối".
        String detail = jdbcTemplate.queryForObject(
                "SELECT after_value FROM audit_log WHERE action = 'ACCESS_DENIED' AND actor_username = ?",
                String.class, PREAUTHORIZE_USERNAME);
        JsonNode detailJson = objectMapper.readTree(detail);
        assertThat(detailJson.path("http_method").asText()).isEqualTo("GET");
        assertThat(detailJson.path("path").asText()).isEqualTo("/audit-logs");
        assertThat(detailJson.path("error_code").asText()).isEqualTo("FORBIDDEN");
    }
}
