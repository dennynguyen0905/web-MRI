package com.vrris.pacs.rest;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.enu.DobPrecision;
import com.vrris.pacs.enu.Gender;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.rule.PatientCodeGenerator;
import com.vrris.pacs.security.JwtService;
import com.vrris.pacs.support.AbstractIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 4 endpoint /patients (doc/api/openapi.yaml): danh sach/tim, xem, tao (patient_code do he thong tu
 * cap theo thu tu trong ngay - IN-01, 2026-12-05), sua. Cung mau voi DepartmentControllerTest - MockMvc that qua filter chain JWT thuc,
 * MySQL thuc qua Testcontainers (AbstractIntegrationTest).
 */
@Transactional
class PatientControllerTest extends AbstractIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private PatientDao patientDao;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private String adminToken;
    private String radiologistToken;

    @BeforeEach
    void seed() {
        adminToken = jwtService.generateToken("admin", List.of("ADMIN"));
        radiologistToken = jwtService.generateToken("bs.cdha", List.of("RADIOLOGIST"));

        save("TEST0001", "Nguyen Van Gia A", "GIA0000000001");
        save("TEST0002", "Le Thi Gia B", "GIA0000000002");
    }

    @Test
    void list_tra_danh_sach_theo_q() throws Exception {
        mockMvc.perform(get("/patients").param("q", "Nguyen")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].patient_code").value("TEST0001"));
    }

    @Test
    void list_tra_401_khi_khong_co_token() throws Exception {
        mockMvc.perform(get("/patients"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    void get_tra_benh_nhan_dung_id() throws Exception {
        Long id = patientDao.findByPatientCode("TEST0001").orElseThrow().getId();

        mockMvc.perform(get("/patients/" + id)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.patient_code").value("TEST0001"))
                .andExpect(jsonPath("$.full_name").value("Nguyen Van Gia A"));
    }

    @Test
    void get_tra_404_khi_khong_tim_thay() throws Exception {
        mockMvc.perform(get("/patients/999999")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("PATIENT_NOT_FOUND"));
    }

    @Test
    void create_thanh_cong_voi_du_truong_bat_buoc_va_tu_sinh_ma() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("full_name", "Tran Van Gia D");
        body.put("date_of_birth", "1990-05-20");
        body.put("dob_precision", "DAY");
        body.put("gender", "M");
        body.put("phone", "0900000010");

        String expectedPrefix = PatientCodeGenerator.datePrefix(LocalDate.now());
        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.patient_code").value(org.hamcrest.Matchers.matchesPattern(
                        "^" + expectedPrefix + "\\d{4}$")))
                .andExpect(jsonPath("$.phone").value("0900000010"))
                .andExpect(jsonPath("$.age").value(org.hamcrest.Matchers.notNullValue()))
                .andExpect(jsonPath("$.age_approximate").value(false));
    }

    @Test
    void create_cap_ma_tang_dan_va_bo_qua_patient_code_client_gui() throws Exception {
        String first = createAndReadCode("Benh Nhan Thu Nhat", "0900000011", "TEST0001");
        String second = createAndReadCode("Benh Nhan Thu Hai", "0900000012", null);

        // Client cu gui "patient_code" trung ma da co -> bi bo qua, khong con 409 PATIENT_DUPLICATE_CODE.
        assertThat(first).isNotEqualTo("TEST0001");
        String prefix = PatientCodeGenerator.datePrefix(LocalDate.now());
        assertThat(first).startsWith(prefix);
        assertThat(second).startsWith(prefix);
        assertThat(Integer.parseInt(second.substring(prefix.length())))
                .isEqualTo(Integer.parseInt(first.substring(prefix.length())) + 1);
    }

    @Test
    void create_bo_qua_so_da_bi_dung_khi_cap_ma() throws Exception {
        // Ma nhap tay truoc day trung dung so ke tiep -> service phai nhay qua, khong vo UNIQUE (500).
        String prefix = PatientCodeGenerator.datePrefix(LocalDate.now());
        String first = createAndReadCode("Benh Nhan Mot", "0900000013", null);
        int next = Integer.parseInt(first.substring(prefix.length())) + 1;
        save(PatientCodeGenerator.format(LocalDate.now(), next), "Ma Chiem Cho", null);

        String second = createAndReadCode("Benh Nhan Hai", "0900000014", null);
        assertThat(second).isEqualTo(PatientCodeGenerator.format(LocalDate.now(), next + 1));
    }

    @Test
    void create_tra_400_khi_thieu_so_dien_thoai() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("full_name", "Thieu So Dien Thoai");
        body.put("dob_precision", "YEAR");
        body.put("gender", "F");

        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void create_tra_400_khi_so_dien_thoai_sai_dinh_dang() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("full_name", "Sai So Dien Thoai");
        body.put("dob_precision", "YEAR");
        body.put("gender", "F");
        body.put("phone", "12345");

        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void create_tra_409_khi_nghi_trung_nguoi_qua_bhxh() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("full_name", "Benh Nhan Moi");
        body.put("dob_precision", "YEAR");
        body.put("gender", "M");
        body.put("phone", "0900000015");
        body.put("social_insurance_no", "GIA0000000001");

        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PATIENT_SUSPECTED_DUPLICATE"));
    }

    @Test
    void create_tra_400_khi_thieu_ho_ten() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("dob_precision", "YEAR");
        body.put("gender", "F");
        body.put("phone", "0900000016");

        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void create_tra_403_khi_sai_vai_tro() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("full_name", "Benh Nhan Khac");
        body.put("dob_precision", "YEAR");
        body.put("gender", "M");
        body.put("phone", "0900000017");

        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void update_sua_tung_phan_khong_doi_truong_khong_gui() throws Exception {
        Long id = patientDao.findByPatientCode("TEST0002").orElseThrow().getId();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("phone", "0911111111");

        mockMvc.perform(patch("/patients/" + id)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.phone").value("0911111111"))
                .andExpect(jsonPath("$.full_name").value("Le Thi Gia B"));
    }

    @Test
    void update_tra_404_khi_khong_tim_thay() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("phone", "0911111111");

        mockMvc.perform(patch("/patients/999999")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("PATIENT_NOT_FOUND"));
    }

    @Test
    void export_tra_file_csv_co_utf8_bom_va_ghi_audit_log_EXPORT_null_khi_nhieu_benh_nhan() throws Exception {
        byte[] bytes = mockMvc.perform(get("/patients/export")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("text/csv"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION,
                        org.hamcrest.Matchers.containsString("danh-sach-benh-nhan_")))
                .andReturn()
                .getResponse()
                .getContentAsByteArray();

        String csv = new String(bytes, StandardCharsets.UTF_8);
        assertThat(csv).startsWith("\uFEFFSTT,Mã bệnh nhân,Mã HIS,Họ tên,");
        assertThat(csv).contains("TEST0001");
        assertThat(csv).contains("TEST0002");

        Integer auditCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'EXPORT' AND entity_type = 'PATIENT' "
                        + "AND patient_id IS NULL AND actor_username = 'bs.cdha'",
                Integer.class);
        assertThat(auditCount).isEqualTo(1);
    }

    @Test
    void export_loc_1_benh_nhan_ghi_audit_log_EXPORT_kem_patient_id() throws Exception {
        Long p1Id = patientDao.findByPatientCode("TEST0001").orElseThrow().getId();

        mockMvc.perform(get("/patients/export")
                        .param("patient_code", "TEST0001")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk());

        Integer auditCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'EXPORT' AND entity_type = 'PATIENT' "
                        + "AND patient_id = ? AND actor_username = 'admin'",
                Integer.class, p1Id);
        assertThat(auditCount).isEqualTo(1);
    }

    @Test
    void export_tra_401_khi_khong_co_token() throws Exception {
        mockMvc.perform(get("/patients/export"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void export_tra_400_khi_sort_khong_hop_le() throws Exception {
        mockMvc.perform(get("/patients/export")
                        .param("sort", "khong_ton_tai,asc")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void export_events_ghi_audit_log_EXPORT_tra_204() throws Exception {
        Long p1Id = patientDao.findByPatientCode("TEST0001").orElseThrow().getId();

        mockMvc.perform(post("/patients/export-events")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"target\":\"PATIENTS\",\"mode\":\"EXPORT\",\"row_count\":1,\"patient_id\":" + p1Id + "}"))
                .andExpect(status().isNoContent());

        Integer auditCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'EXPORT' AND entity_type = 'PATIENT' "
                        + "AND patient_id = ? AND actor_username = 'bs.cdha'",
                Integer.class, p1Id);
        assertThat(auditCount).isEqualTo(1);
    }

    /** POST /patients (khong gui ma, tru khi legacyCode != null) va tra ve patient_code he thong cap. */
    private String createAndReadCode(String fullName, String phone, String legacyCode) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        if (legacyCode != null) {
            body.put("patient_code", legacyCode);
        }
        body.put("full_name", fullName);
        body.put("dob_precision", "YEAR");
        body.put("gender", "M");
        body.put("phone", phone);

        String json = mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        return objectMapper.readTree(json).get("patient_code").asText();
    }

    private Patient save(String code, String fullName, String socialInsuranceNo) {
        Patient p = new Patient();
        p.setPatientCode(code);
        p.setFullName(fullName);
        p.setDobPrecision(DobPrecision.DAY);
        p.setGender(Gender.U);
        p.setSocialInsuranceNo(socialInsuranceNo);
        LocalDateTime now = LocalDateTime.now();
        p.setCreatedAt(now);
        p.setUpdatedAt(now);
        return patientDao.save(p);
    }
}
