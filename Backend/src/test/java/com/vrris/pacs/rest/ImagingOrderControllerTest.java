package com.vrris.pacs.rest;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.dao.AuditLogDao;
import com.vrris.pacs.dao.ClinicalSnapshotDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dao.ServiceItemDao;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.enums.DepartmentType;
import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;
import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.enums.SnapshotSource;
import com.vrris.pacs.model.ClinicalSnapshot;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.security.JwtService;
import com.vrris.pacs.support.AbstractIntegrationTest;
import com.vrris.pacs.support.ClinicianAccounts;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * /imaging-orders (doc/api/openapi.yaml) - IN-02. Cùng mẫu với PatientControllerTest: MockMvc thật
 * qua filter chain JWT thực, MySQL thực qua Testcontainers (AbstractIntegrationTest).
 */
@Transactional
class ImagingOrderControllerTest extends AbstractIntegrationTest {

    private static final String EMPTY_PAYLOAD = "{\"overview\":{},\"labs\":[],\"drugs\":[],\"surgery\":[]}";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private PatientDao patientDao;

    @Autowired
    private DepartmentDao departmentDao;

    @Autowired
    private ServiceItemDao serviceItemDao;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ClinicalSnapshotDao clinicalSnapshotDao;

    @Autowired
    private AuditLogDao auditLogDao;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private String adminToken;
    private String technicianToken;
    private String radiologistToken;
    private Long patientId;
    private Long departmentId;
    private Long serviceItemId;

    @BeforeEach
    void seed() {
        adminToken = jwtService.generateToken("admin", List.of("ADMIN"));
        technicianToken = jwtService.generateToken("ktv", List.of("TECHNICIAN"));
        radiologistToken = jwtService.generateToken("bs.cdha", List.of("RADIOLOGIST"));

        patientId = savePatient("TEST0001").getId();
        departmentId = saveDepartment("K01").getId();
        serviceItemId = saveServiceItem("CT_SO_NAO").getId();
    }

    @Test
    void create_thanh_cong_tao_chi_dinh_kem_study() throws Exception {
        Map<String, Object> study = new LinkedHashMap<>();
        study.put("service_item_id", serviceItemId);
        study.put("scheduled_at", "2026-11-10T08:00:00");

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_id", patientId);
        body.put("ordering_department_id", departmentId);
        body.put("ordering_doctor_name", "BS Nguyen Van A");
        body.put("patient_class", "OUTPATIENT");
        body.put("studies", List.of(study));

        mockMvc.perform(post("/imaging-orders")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.patient_id").value(patientId))
                .andExpect(jsonPath("$.order_code").isNotEmpty())
                .andExpect(jsonPath("$.source").value("MANUAL"))
                .andExpect(jsonPath("$.studies").isArray())
                .andExpect(jsonPath("$.studies[0].accession_number").isNotEmpty())
                .andExpect(jsonPath("$.studies[0].status").value("SCHEDULED"));
    }

    @Test
    void create_tra_422_khi_benh_nhan_khong_ton_tai() throws Exception {
        Map<String, Object> study = new LinkedHashMap<>();
        study.put("service_item_id", serviceItemId);
        study.put("scheduled_at", "2026-11-10T08:00:00");

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_id", 999999);
        body.put("ordering_department_id", departmentId);
        body.put("ordering_doctor_name", "BS Nguyen Van A");
        body.put("patient_class", "OUTPATIENT");
        body.put("studies", List.of(study));

        mockMvc.perform(post("/imaging-orders")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("IMAGING_ORDER_PATIENT_NOT_FOUND"));
    }

    @Test
    void create_tra_400_khi_thieu_studies() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_id", patientId);
        body.put("ordering_department_id", departmentId);
        body.put("ordering_doctor_name", "BS Nguyen Van A");
        body.put("patient_class", "OUTPATIENT");
        body.put("studies", List.of());

        mockMvc.perform(post("/imaging-orders")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void create_tra_403_khi_sai_vai_tro() throws Exception {
        Map<String, Object> study = new LinkedHashMap<>();
        study.put("service_item_id", serviceItemId);
        study.put("scheduled_at", "2026-11-10T08:00:00");

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_id", patientId);
        body.put("ordering_department_id", departmentId);
        body.put("ordering_doctor_name", "BS Nguyen Van A");
        body.put("patient_class", "OUTPATIENT");
        body.put("studies", List.of(study));

        mockMvc.perform(post("/imaging-orders")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    /**
     * Khóa nguồn của audit_log.patient_id cho chỉ định chụp: từ 2026-12-05 AuditLogAspect không còn
     * suy ra patient_id bằng reflection từ DTO trả về - service phải gọi
     * AuditContext.recordPatientId(...). Không có test này thì bỏ nhánh suy luận đi sẽ không có gì
     * báo đỏ nếu service quên gọi.
     */
    @Test
    void create_va_get_chi_dinh_deu_ghi_audit_log_kem_patient_id() throws Exception {
        Map<String, Object> study = new LinkedHashMap<>();
        study.put("service_item_id", serviceItemId);
        study.put("scheduled_at", "2026-11-10T08:00:00");

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_id", patientId);
        body.put("ordering_department_id", departmentId);
        body.put("ordering_doctor_name", "BS Nguyen Van A");
        body.put("patient_class", "OUTPATIENT");
        body.put("studies", List.of(study));

        String created = mockMvc.perform(post("/imaging-orders")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        Long orderId = objectMapper.readTree(created).get("id").asLong();

        Integer createLogs = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'CREATE' AND entity_type = 'IMAGING_ORDER' "
                        + "AND patient_id = ? AND actor_username = 'ktv'",
                Integer.class, patientId);
        assertThat(createLogs).isEqualTo(1);

        mockMvc.perform(get("/imaging-orders/" + orderId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk());

        Integer readLogs = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'READ' AND entity_type = 'IMAGING_ORDER' "
                        + "AND patient_id = ? AND actor_username = 'admin'",
                Integer.class, patientId);
        assertThat(readLogs).isEqualTo(1);
    }

    @Test
    void get_tra_404_khi_khong_tim_thay() throws Exception {
        mockMvc.perform(get("/imaging-orders/999999")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("IMAGING_ORDER_NOT_FOUND"));
    }

    @Test
    void list_loc_theo_patient_id_va_get_tra_chi_tiet_kem_studies() throws Exception {
        Map<String, Object> study = new LinkedHashMap<>();
        study.put("service_item_id", serviceItemId);
        study.put("scheduled_at", "2026-11-10T08:00:00");
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_id", patientId);
        body.put("ordering_department_id", departmentId);
        body.put("ordering_doctor_name", "BS Nguyen Van A");
        body.put("patient_class", "OUTPATIENT");
        body.put("studies", List.of(study));

        String response = mockMvc.perform(post("/imaging-orders")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        Long orderId = ((Number) objectMapper.readValue(response, Map.class).get("id")).longValue();

        mockMvc.perform(get("/imaging-orders").param("patient_id", String.valueOf(patientId))
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1));

        mockMvc.perform(get("/imaging-orders/" + orderId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.studies[0].order_id").value(orderId));
    }

    @Test
    void update_sua_tung_phan() throws Exception {
        Map<String, Object> study = new LinkedHashMap<>();
        study.put("service_item_id", serviceItemId);
        study.put("scheduled_at", "2026-11-10T08:00:00");
        Map<String, Object> createBody = new LinkedHashMap<>();
        createBody.put("patient_id", patientId);
        createBody.put("ordering_department_id", departmentId);
        createBody.put("ordering_doctor_name", "BS Nguyen Van A");
        createBody.put("patient_class", "OUTPATIENT");
        createBody.put("studies", List.of(study));

        String response = mockMvc.perform(post("/imaging-orders")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createBody)))
                .andReturn().getResponse().getContentAsString();
        Long orderId = ((Number) objectMapper.readValue(response, Map.class).get("id")).longValue();

        Map<String, Object> updateBody = new LinkedHashMap<>();
        updateBody.put("clinical_diagnosis", "Chan doan cap nhat");

        mockMvc.perform(patch("/imaging-orders/" + orderId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updateBody)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.clinical_diagnosis").value("Chan doan cap nhat"))
                .andExpect(jsonPath("$.ordering_doctor_name").value("BS Nguyen Van A"));
    }

    @Test
    void addStudyToOrder_them_ca_chup_moi_vao_chi_dinh_da_co() throws Exception {
        Map<String, Object> firstStudy = new LinkedHashMap<>();
        firstStudy.put("service_item_id", serviceItemId);
        firstStudy.put("scheduled_at", "2026-11-10T08:00:00");
        Map<String, Object> createBody = new LinkedHashMap<>();
        createBody.put("patient_id", patientId);
        createBody.put("ordering_department_id", departmentId);
        createBody.put("ordering_doctor_name", "BS Nguyen Van A");
        createBody.put("patient_class", "OUTPATIENT");
        createBody.put("studies", List.of(firstStudy));

        String response = mockMvc.perform(post("/imaging-orders")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createBody)))
                .andReturn().getResponse().getContentAsString();
        Long orderId = ((Number) objectMapper.readValue(response, Map.class).get("id")).longValue();

        Map<String, Object> secondStudy = new LinkedHashMap<>();
        secondStudy.put("service_item_id", serviceItemId);
        secondStudy.put("scheduled_at", "2026-11-12T08:00:00");

        mockMvc.perform(post("/imaging-orders/" + orderId + "/studies")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(secondStudy)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.order_id").value(orderId))
                .andExpect(jsonPath("$.status").value("SCHEDULED"));

        mockMvc.perform(get("/imaging-orders/" + orderId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.studies.length()").value(2));
    }

    /**
     * Cùng lý do với create_va_get_...: từ 2026-12-05 patient_id của audit_log phải do service khai
     * báo, không còn được AuditLogAspect suy ra từ ImagingOrderResponse trả về.
     */
    @Test
    void update_chi_dinh_ghi_audit_log_UPDATE_kem_patient_id() throws Exception {
        Long orderId = createOrder(technicianToken, "BS Nguyen Van A");

        Map<String, Object> updateBody = new LinkedHashMap<>();
        updateBody.put("clinical_diagnosis", "Chan doan cap nhat");

        mockMvc.perform(patch("/imaging-orders/" + orderId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updateBody)))
                .andExpect(status().isOk());

        Integer updateLogs = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'UPDATE' AND entity_type = 'IMAGING_ORDER' "
                        + "AND patient_id = ? AND actor_username = 'ktv'",
                Integer.class, patientId);
        assertThat(updateLogs).isEqualTo(1);
    }

    /* -------------------------------------------------- GET /imaging-orders/{id}/clinical-snapshot (IN-11) */

    @Test
    void getClinicalSnapshot_tra_200_kem_payload_va_ghi_audit_log() throws Exception {
        Long orderId = createOrder(technicianToken, "BS Nguyen Van A");
        saveClinicalSnapshot(orderId, "{\"overview\":{\"chieu_cao\":\"170\"},\"labs\":[],\"drugs\":[],\"surgery\":[]}");

        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.order_id").value(orderId))
                .andExpect(jsonPath("$.source").value("SEED"))
                .andExpect(jsonPath("$.payload.overview.chieu_cao").value("170"))
                .andExpect(jsonPath("$.payload.labs").isArray());

        // patient_id: đọc thông tin lâm sàng của bệnh nhân thì audit_log phải có patient_id
        // (nguyên tắc bất biến). Trước 2026-12-05 cột này là NULL ở đường này - không DTO nào trong
        // chuỗi mang trường "patientId" để AuditLogAspect bám vào bằng reflection.
        boolean audited = auditLogDao.findAll().stream().anyMatch(log ->
                AuditAction.READ == log.getAction()
                        && AuditEntityType.CLINICAL_SNAPSHOT == log.getEntityType()
                        && orderId.equals(log.getEntityId())
                        && patientId.equals(log.getPatientId())
                        && "admin".equals(log.getActorUsername()));
        assertThat(audited).isTrue();
    }

    @Test
    void getClinicalSnapshot_tra_404_khi_chi_dinh_chua_co_snapshot() throws Exception {
        Long orderId = createOrder(technicianToken, "BS Nguyen Van A");

        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("CLINICAL_SNAPSHOT_NOT_FOUND"));
    }

    @Test
    void getClinicalSnapshot_tra_404_khi_khong_tim_thay_chi_dinh() throws Exception {
        mockMvc.perform(get("/imaging-orders/999999/clinical-snapshot")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("IMAGING_ORDER_NOT_FOUND"));
    }

    @Test
    void getClinicalSnapshot_CLINICIAN_tra_200_khi_la_nguoi_chi_dinh() throws Exception {
        // D34 (06-rbac-matrix.md mục 5): KTV nhập tên khớp đúng một tài khoản bác sĩ thì chỉ định thuộc tài khoản đó.
        ClinicianAccounts.save(jdbcTemplate, "bslamsang.test", "BS. Lam Sang (test D34)");
        String clinicianToken = jwtService.generateToken("bslamsang.test", List.of("CLINICIAN"));
        Long orderId = createOrder(technicianToken, "BS. Lam Sang (test D34)");
        saveClinicalSnapshot(orderId, "{\"overview\":{},\"labs\":[],\"drugs\":[],\"surgery\":[]}");

        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + clinicianToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.order_id").value(orderId));
    }

    @Test
    void getClinicalSnapshot_CLINICIAN_tra_403_khi_khong_phai_nguoi_chi_dinh() throws Exception {
        ClinicianAccounts.save(jdbcTemplate, "bslamsang.khac", "BS. Lam Sang Khac (test D34)");
        String clinicianToken = jwtService.generateToken("bslamsang.khac", List.of("CLINICIAN"));
        Long orderId = createOrder(technicianToken, "BS Nguyen Van A");

        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + clinicianToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    /* D34 khi hai bác sĩ trùng họ tên: so theo tài khoản, không so theo tên (V18). */

    @Test
    void hai_bac_si_trung_ten_moi_nguoi_chi_xem_duoc_chi_dinh_minh_tao() throws Exception {
        String tokenA = clinician("bs.trung.a", "BS. Trung Ten");
        String tokenB = clinician("bs.trung.b", "BS. Trung Ten");
        Long orderA = createOrder(tokenA, "BS. Trung Ten");
        Long orderB = createOrder(tokenB, "BS. Trung Ten");
        saveClinicalSnapshot(orderA, EMPTY_PAYLOAD);
        saveClinicalSnapshot(orderB, EMPTY_PAYLOAD);

        assertThat(snapshotStatus(orderA, tokenA)).isEqualTo(200);
        assertThat(snapshotStatus(orderA, tokenB)).isEqualTo(403);
        assertThat(snapshotStatus(orderB, tokenB)).isEqualTo(200);
        assertThat(snapshotStatus(orderB, tokenA)).isEqualTo(403);
    }

    @Test
    void ky_thuat_vien_nhap_ho_ten_bi_trung_thi_khong_doan_bac_si_nao() throws Exception {
        String tokenA = clinician("bs.trung.a", "BS. Trung Ten");
        String tokenB = clinician("bs.trung.b", "BS. Trung Ten");
        Long orderId = createOrder(technicianToken, "BS. Trung Ten");
        saveClinicalSnapshot(orderId, EMPTY_PAYLOAD);

        assertThat(snapshotStatus(orderId, tokenA)).isEqualTo(403);
        assertThat(snapshotStatus(orderId, tokenB)).isEqualTo(403);
        assertThat(snapshotStatus(orderId, adminToken)).isEqualTo(200);
    }

    /** MySQL so chuỗi không phân biệt dấu và hoa thường; tên chỉ khác dấu vẫn là hai người khác nhau. */
    @Test
    void ten_chi_khac_dau_hoac_hoa_thuong_khong_duoc_coi_la_trung() throws Exception {
        String token = clinician("bs.co.dau", "BS. Lê Gia Lập");
        Long khacDau = createOrder(technicianToken, "BS. Le Gia Lap");
        Long khacHoaThuong = createOrder(technicianToken, "bs. lê gia lập");
        Long dungTen = createOrder(technicianToken, "BS. Lê Gia Lập");
        for (Long id : List.of(khacDau, khacHoaThuong, dungTen)) {
            saveClinicalSnapshot(id, EMPTY_PAYLOAD);
        }

        assertThat(snapshotStatus(khacDau, token)).isEqualTo(403);
        assertThat(snapshotStatus(khacHoaThuong, token)).isEqualTo(403);
        assertThat(snapshotStatus(dungTen, token)).isEqualTo(200);
    }

    @Test
    void bac_si_trung_ten_gui_lai_dung_ten_cu_khong_chiem_duoc_chi_dinh() throws Exception {
        String tokenA = clinician("bs.trung.a", "BS. Trung Ten");
        String tokenB = clinician("bs.trung.b", "BS. Trung Ten");
        Long orderA = createOrder(tokenA, "BS. Trung Ten");
        saveClinicalSnapshot(orderA, EMPTY_PAYLOAD);

        patchDoctor(orderA, tokenB, "BS. Trung Ten");

        assertThat(snapshotStatus(orderA, tokenB)).isEqualTo(403);
        assertThat(snapshotStatus(orderA, tokenA)).isEqualTo(200);
    }

    @Test
    void doi_bac_si_chi_dinh_thi_quyen_xem_lam_sang_chuyen_theo() throws Exception {
        String tokenA = clinician("bs.cu", "BS. Cu");
        String tokenB = clinician("bs.moi", "BS. Moi");
        Long orderId = createOrder(tokenA, "BS. Cu");
        saveClinicalSnapshot(orderId, EMPTY_PAYLOAD);

        patchDoctor(orderId, technicianToken, "BS. Moi");

        assertThat(snapshotStatus(orderId, tokenA)).isEqualTo(403);
        assertThat(snapshotStatus(orderId, tokenB)).isEqualTo(200);
    }

    /** Trước 2026-12-31 bác sĩ tự ghi tên mình lên ca người khác là xem được hồ sơ. */
    @Test
    void bac_si_khong_doi_duoc_bac_si_chi_dinh_tren_ca_cua_nguoi_khac() throws Exception {
        String tokenA = clinician("bs.chu", "BS. Chu Ca");
        String tokenB = clinician("bs.khac", "BS. Nguoi Khac");
        Long cuaA = createOrder(tokenA, "BS. Chu Ca");
        Long chuaGanTaiKhoan = createOrder(technicianToken, "BS. Khong Co Tai Khoan");

        for (Long orderId : List.of(cuaA, chuaGanTaiKhoan)) {
            saveClinicalSnapshot(orderId, EMPTY_PAYLOAD);
            patchDoctorResult(orderId, tokenB, "BS. Nguoi Khac")
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
            assertThat(snapshotStatus(orderId, tokenB)).isEqualTo(403);
        }
        assertThat(snapshotStatus(cuaA, tokenA)).isEqualTo(200);
    }

    @Test
    void bac_si_chuyen_duoc_chi_dinh_cua_minh_va_van_sua_duoc_truong_khac_tren_ca_nguoi_khac() throws Exception {
        String tokenA = clinician("bs.chu", "BS. Chu Ca");
        String tokenB = clinician("bs.khac", "BS. Nguoi Khac");
        Long orderId = createOrder(tokenA, "BS. Chu Ca");
        saveClinicalSnapshot(orderId, EMPTY_PAYLOAD);

        mockMvc.perform(patch("/imaging-orders/" + orderId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"clinical_diagnosis\": \"Chan doan gia lap\"}"))
                .andExpect(status().isOk());
        patchDoctor(orderId, tokenA, "BS. Nguoi Khac");

        assertThat(snapshotStatus(orderId, tokenB)).isEqualTo(200);
        assertThat(snapshotStatus(orderId, tokenA)).isEqualTo(403);
    }

    private String clinician(String username, String fullName) {
        ClinicianAccounts.save(jdbcTemplate, username, fullName);
        return jwtService.generateToken(username, List.of("CLINICIAN"));
    }

    private int snapshotStatus(Long orderId, String token) throws Exception {
        return mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andReturn().getResponse().getStatus();
    }

    private void patchDoctor(Long orderId, String token, String doctorName) throws Exception {
        patchDoctorResult(orderId, token, doctorName).andExpect(status().isOk());
    }

    private ResultActions patchDoctorResult(Long orderId, String token, String doctorName) throws Exception {
        return mockMvc.perform(patch("/imaging-orders/" + orderId)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("ordering_doctor_name", doctorName))));
    }

    private Long createOrder(String token, String orderingDoctorName) throws Exception {
        Map<String, Object> study = new LinkedHashMap<>();
        study.put("service_item_id", serviceItemId);
        study.put("scheduled_at", "2026-11-10T08:00:00");

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_id", patientId);
        body.put("ordering_department_id", departmentId);
        body.put("ordering_doctor_name", orderingDoctorName);
        body.put("patient_class", "OUTPATIENT");
        body.put("studies", List.of(study));

        String response = mockMvc.perform(post("/imaging-orders")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return ((Number) objectMapper.readValue(response, Map.class).get("id")).longValue();
    }

    private void saveClinicalSnapshot(Long orderId, String payloadJson) {
        ClinicalSnapshot snapshot = new ClinicalSnapshot();
        snapshot.setOrderId(orderId);
        snapshot.setPayload(payloadJson);
        snapshot.setFetchedAt(LocalDateTime.now());
        snapshot.setSource(SnapshotSource.SEED);
        clinicalSnapshotDao.save(snapshot);
    }

    private Patient savePatient(String code) {
        Patient p = new Patient();
        p.setPatientCode(code);
        p.setFullName("Benh nhan " + code);
        p.setDobPrecision(DobPrecision.DAY);
        p.setGender(Gender.U);
        LocalDateTime now = LocalDateTime.now();
        p.setCreatedAt(now);
        p.setUpdatedAt(now);
        return patientDao.save(p);
    }

    private Department saveDepartment(String code) {
        Department d = new Department();
        d.setCode(code);
        d.setName("Khoa " + code);
        d.setType(DepartmentType.KHOA);
        d.setSortOrder(1);
        d.setIsActive(true);
        return departmentDao.save(d);
    }

    private ServiceItem saveServiceItem(String code) {
        ServiceItem s = new ServiceItem();
        s.setCode(code);
        s.setName("Chup " + code);
        s.setModality(Modality.CT);
        s.setIsActive(true);
        return serviceItemDao.save(s);
    }
}
