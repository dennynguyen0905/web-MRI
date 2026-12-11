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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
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
 * /imaging-orders (doc/api/openapi.yaml) - IN-02. Cung mau voi PatientControllerTest: MockMvc that
 * qua filter chain JWT thuc, MySQL thuc qua Testcontainers (AbstractIntegrationTest).
 */
@Transactional
class ImagingOrderControllerTest extends AbstractIntegrationTest {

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
     * Khoa nguon cua audit_log.patient_id cho chi dinh chup: tu 2026-12-05 AuditLogAspect khong con
     * suy ra patient_id bang reflection tu DTO tra ve - service phai goi
     * AuditContext.recordPatientId(...). Khong co test nay thi bo nhanh suy luan di se khong co gi
     * bao do neu service quen goi.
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
     * Cung ly do voi create_va_get_...: tu 2026-12-05 patient_id cua audit_log phai do service khai
     * bao, khong con duoc AuditLogAspect suy ra tu ImagingOrderResponse tra ve.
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

        // patient_id: doc thong tin lam sang cua benh nhan thi audit_log phai co patient_id
        // (nguyen tac bat bien). Truoc 2026-12-05 cot nay la NULL o duong nay - khong DTO nao trong
        // chuoi mang truong "patientId" de AuditLogAspect bam vao bang reflection.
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
        // D34 (06-rbac-matrix.md muc 5): ordering_doctor_name khop full_name cua app_user goi API.
        saveAppUser("bslamsang.test", "BS. Lam Sang (test D34)");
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
        saveAppUser("bslamsang.khac", "BS. Lam Sang Khac (test D34)");
        String clinicianToken = jwtService.generateToken("bslamsang.khac", List.of("CLINICIAN"));
        Long orderId = createOrder(technicianToken, "BS Nguyen Van A");

        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + clinicianToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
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

    /** Chua co model.AppUser day du luc viet test nay nen them bang SQL - giong PrintControllerTest. */
    private void saveAppUser(String username, String fullName) {
        jdbcTemplate.update(
                "INSERT INTO app_user (username, password_hash, full_name, email) VALUES (?, ?, ?, ?)",
                username, "khong-dung-trong-test", fullName, username + "@vr-ris.local");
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
