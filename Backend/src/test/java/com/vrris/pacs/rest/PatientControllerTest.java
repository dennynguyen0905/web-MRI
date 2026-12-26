package com.vrris.pacs.rest;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;
import com.vrris.pacs.model.Patient;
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
 * Các endpoint /patients (doc/api/openapi.yaml): danh sách/tìm, xem, tạo (chặn trùng patient_code -
 * IN-01), sửa, xuất CSV. Cùng mẫu với DepartmentControllerTest - MockMvc thật qua filter chain JWT thực,
 * MySQL thực qua Testcontainers (AbstractIntegrationTest).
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
    private String technicianToken;
    private String radiologistToken;

    @BeforeEach
    void seed() {
        adminToken = jwtService.generateToken("admin", List.of("ADMIN"));
        technicianToken = jwtService.generateToken("ktv", List.of("TECHNICIAN"));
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
    void create_thanh_cong_voi_du_truong_bat_buoc() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_code", "TEST0010");
        body.put("full_name", "Tran Van Gia D");
        body.put("date_of_birth", "1990-05-20");
        body.put("dob_precision", "DAY");
        body.put("gender", "M");
        body.put("social_insurance_no", nextBhxh());

        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.patient_code").value("TEST0010"))
                .andExpect(jsonPath("$.age").value(org.hamcrest.Matchers.notNullValue()))
                .andExpect(jsonPath("$.age_approximate").value(false));
    }

    /**
     * Tiếp nhận không phải gõ mã bệnh nhân: không gửi patient_code thì hệ thống cấp mã theo thứ tự
     * trong ngày (rule.PatientCodeGenerator) - "BN" + YYMMDD + 3 chữ số tăng dần.
     */
    @Test
    void create_tu_cap_patient_code_tang_dan_khi_khong_gui_ma() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("full_name", "Benh Nhan Khong Ma");
        body.put("dob_precision", "DAY");
        body.put("gender", "F");
        body.put("social_insurance_no", nextBhxh());
        body.put("phone", "0912345678");

        String first = mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.patient_code").value(org.hamcrest.Matchers.startsWith("BN")))
                .andExpect(jsonPath("$.phone").value("0912345678"))
                .andReturn().getResponse().getContentAsString();

        body.put("full_name", "Benh Nhan Khong Ma Hai");
        body.put("social_insurance_no", nextBhxh());
        String second = mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();

        String firstCode = objectMapper.readTree(first).get("patient_code").asText();
        String secondCode = objectMapper.readTree(second).get("patient_code").asText();
        // "BN" + YYMMDD + 3 chữ số = 11 ký tự, phần sau tiền tố là số.
        org.assertj.core.api.Assertions.assertThat(firstCode).hasSize(11);
        org.assertj.core.api.Assertions.assertThat(firstCode.substring(2)).containsOnlyDigits();
        // Cùng tiền tố ngày, số thứ tự sau lớn hơn số trước đúng một.
        org.assertj.core.api.Assertions.assertThat(secondCode.substring(0, 8)).isEqualTo(firstCode.substring(0, 8));
        org.assertj.core.api.Assertions.assertThat(Integer.parseInt(secondCode.substring(8)))
                .isEqualTo(Integer.parseInt(firstCode.substring(8)) + 1);
    }

    @Test
    void create_tra_409_khi_trung_patient_code() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_code", "TEST0001");
        body.put("full_name", "Ten Khac");
        body.put("dob_precision", "YEAR");
        body.put("gender", "F");
        body.put("social_insurance_no", nextBhxh());

        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PATIENT_DUPLICATE_CODE"));
    }

    @Test
    void create_tra_409_khi_nghi_trung_nguoi_qua_bhxh() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_code", "TEST0011");
        body.put("full_name", "Benh Nhan Moi");
        body.put("dob_precision", "YEAR");
        body.put("gender", "M");
        body.put("social_insurance_no", "GIA0000000001");

        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PATIENT_SUSPECTED_DUPLICATE"));
    }

    /**
     * Thiếu trường bắt buộc THẬT (họ tên) vẫn là 400. Lưu ý: thiếu patient_code KHÔNG còn là lỗi -
     * hệ thống tự cấp mã, xem create_tu_cap_patient_code_tang_dan_khi_khong_gui_ma.
     */
    @Test
    void create_tra_400_khi_thieu_truong_bat_buoc() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_code", "TEST0013");
        body.put("dob_precision", "YEAR");
        body.put("gender", "F");
        body.put("social_insurance_no", nextBhxh());

        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void create_tra_403_khi_sai_vai_tro() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_code", "TEST0012");
        body.put("full_name", "Benh Nhan Khac");
        body.put("dob_precision", "YEAR");
        body.put("gender", "M");
        body.put("social_insurance_no", nextBhxh());

        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"O", "U"})
    void create_tra_400_khi_gioi_tinh_khong_phai_nam_hoac_nu(String gender) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("full_name", "Benh Nhan Gioi Tinh");
        body.put("dob_precision", "DAY");
        body.put("gender", gender);
        body.put("social_insurance_no", nextBhxh());

        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"", "   ", "-"})
    void create_tra_400_khi_thieu_ma_bhxh(String bhxh) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("full_name", "Benh Nhan Thieu BHXH");
        body.put("dob_precision", "DAY");
        body.put("gender", "F");
        if (!"-".equals(bhxh)) {
            body.put("social_insurance_no", bhxh);
        }

        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        org.assertj.core.api.Assertions.assertThat(patientDao.findByPatientCode("TEST9999")).isEmpty();
    }

    @Test
    void update_chi_nhan_nam_nu_va_khong_cho_xoa_trang_ma_bhxh() throws Exception {
        Long id = patientDao.findByPatientCode("TEST0002").orElseThrow().getId();

        mockMvc.perform(patch("/patients/" + id)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"gender\":\"U\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

        mockMvc.perform(patch("/patients/" + id)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"social_insurance_no\":\"  \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

        mockMvc.perform(patch("/patients/" + id)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"gender\":\"F\",\"social_insurance_no\":\"BHXHMOI0002\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.gender").value("F"))
                .andExpect(jsonPath("$.social_insurance_no").value("BHXHMOI0002"));
    }

    @Test
    void update_sua_tung_phan_khong_doi_truong_khong_gui() throws Exception {
        Long id = patientDao.findByPatientCode("TEST0002").orElseThrow().getId();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("phone", "0911111111");

        mockMvc.perform(patch("/patients/" + id)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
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
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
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

    /* ------------------------------------------------------------------ Trùng số điện thoại */

    @Test
    void list_loc_theo_phone_tra_ho_so_dung_so_du_khac_dinh_dang() throws Exception {
        savePerson("TEST0201", "Nguyen Van Gia M", LocalDate.of(1980, 1, 1), "0912 345 678");
        savePerson("TEST0202", "Nguyen Thi Gia N", LocalDate.of(1985, 2, 2), "0912345679");

        mockMvc.perform(get("/patients").param("phone", "+84912345678")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].patient_code").value("TEST0201"));
    }

    @Test
    void list_phone_khong_hop_le_tra_rong_chu_khong_bo_loc() throws Exception {
        mockMvc.perform(get("/patients").param("phone", "123")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(0))
                .andExpect(jsonPath("$.items").isEmpty());
    }

    @Test
    void create_cho_qua_khi_chi_trung_so_dien_thoai_khac_nguoi() throws Exception {
        savePerson("TEST0201", "Nguyen Van Gia M", LocalDate.of(1980, 1, 1), "0912345678");

        // Cha con dùng chung một số: khác họ tên và ngày sinh -> chỉ cảnh báo mềm ở frontend, không chặn.
        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody("Nguyen Van Gia Con", "2010-03-03", "0912345678")))
                .andExpect(status().isCreated());
    }

    @Test
    void create_tra_409_khi_trung_so_dien_thoai_ho_ten_va_ngay_sinh() throws Exception {
        savePerson("TEST0201", "Nguyễn Văn Giả M", LocalDate.of(1980, 1, 1), "0912 345 678");

        // Khác định dạng số (+84), không dấu, khác hoa thường vẫn là cùng một người.
        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody("NGUYEN VAN GIA M", "1980-01-01", "+84912345678")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PATIENT_SUSPECTED_DUPLICATE_PHONE"));
    }

    @Test
    void create_cho_qua_khi_trung_so_va_ten_nhung_khac_ngay_sinh() throws Exception {
        savePerson("TEST0201", "Nguyen Van Gia M", LocalDate.of(1980, 1, 1), "0912345678");

        mockMvc.perform(post("/patients")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody("Nguyen Van Gia M", "1999-09-09", "0912345678")))
                .andExpect(status().isCreated());
    }

    @Test
    void update_tra_409_khi_doi_so_dien_thoai_thanh_bo_ba_trung_nguoi_khac() throws Exception {
        savePerson("TEST0201", "Nguyen Van Gia M", LocalDate.of(1980, 1, 1), "0912345678");
        Long otherId = savePerson("TEST0202", "Nguyen Van Gia M", LocalDate.of(1980, 1, 1), "0988888888").getId();

        mockMvc.perform(patch("/patients/" + otherId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"phone\":\"0912345678\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PATIENT_SUSPECTED_DUPLICATE_PHONE"));
    }

    @Test
    void update_khong_chan_oan_khi_sua_dia_chi_cua_ho_so_da_trung_tu_truoc() throws Exception {
        // Hai hồ sơ đã trùng bộ ba từ trước (dữ liệu cũ): sửa địa chỉ không đụng tới ba trường nên không bị chặn.
        savePerson("TEST0201", "Nguyen Van Gia M", LocalDate.of(1980, 1, 1), "0912345678");
        Long dupId = savePerson("TEST0202", "Nguyen Van Gia M", LocalDate.of(1980, 1, 1), "0912345678").getId();

        mockMvc.perform(patch("/patients/" + dupId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"address\":\"Dia chi gia moi\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.address").value("Dia chi gia moi"));
    }

    @Test
    void update_cho_qua_khi_gui_lai_dung_so_dien_thoai_cua_chinh_minh() throws Exception {
        Long id = savePerson("TEST0201", "Nguyen Van Gia M", LocalDate.of(1980, 1, 1), "0912345678").getId();

        mockMvc.perform(patch("/patients/" + id)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"phone\":\"0912 345 678\"}"))
                .andExpect(status().isOk());
    }

    private int bhxhSeq;

    /** Mã BHXH khác nhau cho mỗi lần tạo (BHXH là trường bắt buộc và không được trùng giữa hai người). */
    private String nextBhxh() {
        return "TESTBHXH" + String.format("%05d", ++bhxhSeq);
    }

    private String createBody(String fullName, String dateOfBirth, String phone) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("full_name", fullName);
        body.put("date_of_birth", dateOfBirth);
        body.put("dob_precision", "DAY");
        body.put("gender", "M");
        body.put("social_insurance_no", nextBhxh());
        body.put("phone", phone);
        return objectMapper.writeValueAsString(body);
    }

    private Patient savePerson(String code, String fullName, LocalDate dateOfBirth, String phone) {
        Patient p = save(code, fullName, null);
        p.setDateOfBirth(dateOfBirth);
        p.setPhone(phone);
        return patientDao.save(p);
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
