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
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Sửa thông tin lâm sàng và lịch sử phiên bản (V15): PUT /imaging-orders/{id}/clinical-snapshot và
 * GET .../versions. Cùng khuôn với ImagingOrderControllerTest: MockMvc qua filter JWT thật, MySQL thật.
 */
@Transactional
class ClinicalSnapshotControllerTest extends AbstractIntegrationTest {

    private static final String SEED_PAYLOAD = "{\"overview\":{\"Lý do khám\":\"Đau đầu\"},"
            + "\"labs\":[{\"stt\":1,\"ten\":\"Glucose\",\"trang_thai\":\"Bình thường\"}],"
            + "\"functional\":[{\"ten_dich_vu\":\"Điện tim\",\"ket_qua\":\"Nhịp xoang\"}],"
            + "\"drugs\":[],\"surgery\":[]}";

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
    /** Bác sĩ lâm sàng tên "BS Nguyen Van A": là người chỉ định của hầu hết chỉ định dựng trong test (D34). */
    private String clinicianToken;
    private Long patientId;
    private Long departmentId;
    private Long serviceItemId;

    @BeforeEach
    void seed() {
        adminToken = jwtService.generateToken("admin", List.of("ADMIN"));
        technicianToken = jwtService.generateToken("ktv.test", List.of("TECHNICIAN"));
        saveAppUser("bslamsang.a", "BS Nguyen Van A");
        clinicianToken = jwtService.generateToken("bslamsang.a", List.of("CLINICIAN"));
        patientId = savePatient("TEST0001").getId();
        departmentId = saveDepartment("K01").getId();
        serviceItemId = saveServiceItem("CT_SO_NAO").getId();
    }

    /* ------------------------------------------------------------------ PUT: sửa */

    @Test
    void CLINICIAN_sua_ban_seed_ghi_phien_ban_2_giu_functional_va_ghi_audit_log() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");
        saveSnapshot(orderId, SEED_PAYLOAD);

        putSnapshot(orderId, clinicianToken, body(1, "Ghi chú sửa lần đầu"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version_no").value(2))
                .andExpect(jsonPath("$.source").value("MANUAL"))
                .andExpect(jsonPath("$.updated_by").value("bslamsang.a"))
                .andExpect(jsonPath("$.payload.overview['Lý do khám']").value("Ho kéo dài"))
                .andExpect(jsonPath("$.payload.labs[0].stt").value(1))
                .andExpect(jsonPath("$.payload.labs[1].stt").value(2))
                .andExpect(jsonPath("$.payload.labs[1].trang_thai").value("Tăng"))
                .andExpect(jsonPath("$.payload.drugs[0].so_luong").value(30))
                .andExpect(jsonPath("$.payload.surgery[0].ngay").value("2026-12-01"))
                // tab 3 (functional) không nằm trong phần sửa nên phải còn nguyên
                .andExpect(jsonPath("$.payload.functional[0].ten_dich_vu").value("Điện tim"));

        // GET hiện hành thấy bản mới
        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version_no").value(2))
                .andExpect(jsonPath("$.source").value("MANUAL"));

        boolean audited = auditLogDao.findAll().stream().anyMatch(log ->
                AuditAction.UPDATE == log.getAction()
                        && AuditEntityType.CLINICAL_SNAPSHOT == log.getEntityType()
                        && orderId.equals(log.getEntityId())
                        && patientId.equals(log.getPatientId())
                        && "bslamsang.a".equals(log.getActorUsername()));
        assertThat(audited).isTrue();
    }

    @Test
    void sua_giu_lai_ban_goc_thanh_phien_ban_1_va_ban_moi_la_phien_ban_2() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");
        saveSnapshot(orderId, SEED_PAYLOAD);
        putSnapshot(orderId, clinicianToken, body(1, "Sửa lần đầu")).andExpect(status().isOk());

        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot/versions")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].version_no").value(2))
                .andExpect(jsonPath("$[0].current").value(true))
                .andExpect(jsonPath("$[0].source").value("MANUAL"))
                .andExpect(jsonPath("$[0].edited_by").value("bslamsang.a"))
                .andExpect(jsonPath("$[0].change_note").value("Sửa lần đầu"))
                .andExpect(jsonPath("$[1].version_no").value(1))
                .andExpect(jsonPath("$[1].current").value(false))
                .andExpect(jsonPath("$[1].source").value("SEED"))
                .andExpect(jsonPath("$[1].change_note").value("Bản gốc"));

        // bản gốc còn nguyên nội dung cũ
        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot/versions/1")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version_no").value(1))
                .andExpect(jsonPath("$.current").value(false))
                .andExpect(jsonPath("$.payload.overview['Lý do khám']").value("Đau đầu"));
        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot/versions/2")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.current").value(true))
                .andExpect(jsonPath("$.payload.overview['Lý do khám']").value("Ho kéo dài"));
    }

    @Test
    void sua_lan_hai_tang_len_phien_ban_3() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");
        saveSnapshot(orderId, SEED_PAYLOAD);
        putSnapshot(orderId, clinicianToken, body(1, null)).andExpect(status().isOk());

        putSnapshot(orderId, clinicianToken, body(2, null))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version_no").value(3));

        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot/versions")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(jsonPath("$.length()").value(3));
    }

    @Test
    void chi_dinh_chua_co_snapshot_thi_base_version_0_tao_moi_phien_ban_1() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");

        putSnapshot(orderId, clinicianToken, body(0, "Nhập mới"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version_no").value(1))
                .andExpect(jsonPath("$.source").value("MANUAL"))
                .andExpect(jsonPath("$.payload.functional").isArray());

        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot/versions")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].change_note").value("Nhập mới"));
    }

    @Test
    void tao_moi_ma_base_version_khac_0_tra_409() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");

        putSnapshot(orderId, clinicianToken, body(3, null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CLINICAL_SNAPSHOT_VERSION_CONFLICT"));
    }

    @Test
    void base_version_cu_tra_409_va_khong_ghi_gi() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");
        saveSnapshot(orderId, SEED_PAYLOAD);
        putSnapshot(orderId, clinicianToken, body(1, null)).andExpect(status().isOk());

        putSnapshot(orderId, clinicianToken, body(1, null))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CLINICAL_SNAPSHOT_VERSION_CONFLICT"));

        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(jsonPath("$.version_no").value(2));
    }

    @Test
    void sua_tra_404_khi_khong_co_chi_dinh() throws Exception {
        putSnapshot(999999L, clinicianToken, body(0, null))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("IMAGING_ORDER_NOT_FOUND"));
    }

    /* ------------------------------------------------------------------ PUT: dữ liệu vào */

    @Test
    void gia_tri_overview_trong_bi_bo_va_chuoi_duoc_cat_khoang_trang() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");
        Map<String, Object> body = body(0, null);
        Map<String, String> overview = new LinkedHashMap<>();
        overview.put("Bệnh sử", "  Ho 3 tuần  ");
        overview.put("Tiền sử", "   ");
        body.put("overview", overview);

        putSnapshot(orderId, clinicianToken, body)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.payload.overview['Bệnh sử']").value("Ho 3 tuần"))
                .andExpect(jsonPath("$.payload.overview['Tiền sử']").doesNotExist());
    }

    @Test
    void so_luong_thuoc_khong_duong_tra_400() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");
        Map<String, Object> body = body(0, null);
        body.put("drugs", List.of(Map.of("ten", "Paracetamol 500 mg", "so_luong", 0, "don_vi", "viên")));

        putSnapshot(orderId, clinicianToken, body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void ten_xet_nghiem_trong_tra_400() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");
        Map<String, Object> body = body(0, null);
        body.put("labs", List.of(Map.of("ten", " ", "trang_thai", "Tăng")));

        putSnapshot(orderId, clinicianToken, body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void thieu_phan_surgery_tra_400() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");
        Map<String, Object> body = body(0, null);
        body.remove("surgery");

        putSnapshot(orderId, clinicianToken, body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    /* ------------------------------------------------------------------ phân quyền */

    @Test
    void CLINICIAN_sua_duoc_chi_dinh_cua_minh() throws Exception {
        saveAppUser("bslamsang.sua", "BS. Lam Sang Sua");
        String token = jwtService.generateToken("bslamsang.sua", List.of("CLINICIAN"));
        Long orderId = createOrder("BS. Lam Sang Sua");
        saveSnapshot(orderId, SEED_PAYLOAD);

        putSnapshot(orderId, token, body(1, null))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.updated_by").value("bslamsang.sua"));
    }

    @Test
    void CLINICIAN_khong_sua_duoc_chi_dinh_cua_nguoi_khac() throws Exception {
        saveAppUser("bslamsang.khac", "BS. Lam Sang Khac");
        String token = jwtService.generateToken("bslamsang.khac", List.of("CLINICIAN"));
        Long orderId = createOrder("BS Nguyen Van A");
        saveSnapshot(orderId, SEED_PAYLOAD);

        putSnapshot(orderId, token, body(1, null))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        // không để lại dấu vết nào: vẫn phiên bản 1, nguồn cũ
        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(jsonPath("$.version_no").value(1))
                .andExpect(jsonPath("$.source").value("SEED"));
    }

    @Test
    void ADMIN_TECHNICIAN_RADIOLOGIST_APPROVER_khong_duoc_sua() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");
        saveSnapshot(orderId, SEED_PAYLOAD);
        for (String role : List.of("ADMIN", "TECHNICIAN", "RADIOLOGIST", "APPROVER")) {
            String token = jwtService.generateToken("user." + role.toLowerCase(), List.of(role));
            putSnapshot(orderId, token, body(1, null)).andExpect(status().isForbidden());
        }
    }

    @Test
    void chua_dang_nhap_tra_401() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");
        mockMvc.perform(put("/imaging-orders/" + orderId + "/clinical-snapshot")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body(0, null))))
                .andExpect(status().isUnauthorized());
    }

    /* ------------------------------------------------------------------ lịch sử phiên bản */

    @Test
    void xem_lich_su_tra_404_khi_chua_co_snapshot() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");

        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot/versions")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("CLINICAL_SNAPSHOT_NOT_FOUND"));
    }

    @Test
    void snapshot_chua_sua_van_co_lich_su_la_ban_hien_hanh_duy_nhat() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");
        saveSnapshot(orderId, SEED_PAYLOAD);

        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot/versions")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].version_no").value(1))
                .andExpect(jsonPath("$[0].current").value(true));
    }

    @Test
    void xem_phien_ban_khong_ton_tai_tra_404() throws Exception {
        Long orderId = createOrder("BS Nguyen Van A");
        saveSnapshot(orderId, SEED_PAYLOAD);

        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot/versions/99")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("CLINICAL_SNAPSHOT_VERSION_NOT_FOUND"));
    }

    @Test
    void CLINICIAN_khong_xem_duoc_lich_su_cua_chi_dinh_nguoi_khac() throws Exception {
        saveAppUser("bslamsang.khac2", "BS. Lam Sang Khac Hai");
        String token = jwtService.generateToken("bslamsang.khac2", List.of("CLINICIAN"));
        Long orderId = createOrder("BS Nguyen Van A");
        saveSnapshot(orderId, SEED_PAYLOAD);

        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot/versions")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/imaging-orders/" + orderId + "/clinical-snapshot/versions/1")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isForbidden());
    }

    /* ------------------------------------------------------------------ hỗ trợ */

    private ResultActions putSnapshot(Long orderId, String token, Map<String, Object> body) throws Exception {
        return mockMvc.perform(put("/imaging-orders/" + orderId + "/clinical-snapshot")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    }

    /** Request hợp lệ đủ bốn phần; mỗi test sửa phần cần thử. */
    private Map<String, Object> body(int baseVersion, String changeNote) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("base_version", baseVersion);
        body.put("overview", new LinkedHashMap<>(Map.of("Lý do khám", "Ho kéo dài")));
        body.put("labs", List.of(
                Map.of("ten", "Glucose máu lúc đói: 5,6 mmol/L", "trang_thai", "Bình thường"),
                Map.of("ten", "Cholesterol toàn phần: 6,1 mmol/L", "trang_thai", "Tăng")));
        body.put("drugs", List.of(Map.of("ten", "Amlodipin 5 mg", "so_luong", 30, "don_vi", "viên")));
        Map<String, Object> surgery = new LinkedHashMap<>();
        surgery.put("ten", "Nội soi dạ dày");
        surgery.put("ngay", "2026-12-01");
        surgery.put("ghi_chu", "Không biến chứng");
        body.put("surgery", List.of(surgery));
        if (changeNote != null) {
            body.put("change_note", changeNote);
        }
        return body;
    }

    private Long createOrder(String orderingDoctorName) throws Exception {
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
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return ((Number) objectMapper.readValue(response, Map.class).get("id")).longValue();
    }

    private void saveSnapshot(Long orderId, String payloadJson) {
        ClinicalSnapshot snapshot = new ClinicalSnapshot();
        snapshot.setOrderId(orderId);
        snapshot.setPayload(payloadJson);
        snapshot.setFetchedAt(LocalDateTime.now());
        snapshot.setSource(SnapshotSource.SEED);
        clinicalSnapshotDao.save(snapshot);
    }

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
