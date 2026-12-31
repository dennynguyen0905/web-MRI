package com.vrris.pacs.rest;

import com.vrris.pacs.dao.ClinicalSnapshotDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.ImagingOrderDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dao.ReportDao;
import com.vrris.pacs.dao.ServiceItemDao;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.enums.DepartmentType;
import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;
import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.enums.OrderSource;
import com.vrris.pacs.enums.PatientClass;
import com.vrris.pacs.enums.ReportOrigin;
import com.vrris.pacs.enums.ReportStatus;
import com.vrris.pacs.enums.SnapshotSource;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.enums.SyncStatus;
import com.vrris.pacs.integration.PacsGateway;
import com.vrris.pacs.model.ClinicalSnapshot;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Report;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.model.Study;
import com.vrris.pacs.security.JwtService;
import com.vrris.pacs.support.AbstractIntegrationTest;
import com.vrris.pacs.support.ClinicianAccounts;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * GET /patients/{patientId}/timeline: hồ sơ / lịch sử khám theo bệnh nhân. Cùng khuôn với
 * ClinicalSnapshotControllerTest: MockMvc qua filter JWT thật, MySQL thật qua Testcontainers.
 */
@Transactional
class PatientTimelineControllerTest extends AbstractIntegrationTest {

    private static final String PAYLOAD_A = "{\"overview\":{\"Lý do khám\":\"Đau đầu\"},\"labs\":[],"
            + "\"functional\":[],\"drugs\":[],\"surgery\":[]}";
    private static final String PAYLOAD_B = "{\"overview\":{\"Lý do khám\":\"Ho kéo dài\"},\"labs\":[],"
            + "\"functional\":[],\"drugs\":[],\"surgery\":[]}";

    @Autowired
    private MockMvc mockMvc;
    @MockBean
    private PacsGateway pacsGateway;
    @Autowired
    private PatientDao patientDao;
    @Autowired
    private DepartmentDao departmentDao;
    @Autowired
    private ServiceItemDao serviceItemDao;
    @Autowired
    private ImagingOrderDao imagingOrderDao;
    @Autowired
    private StudyDao studyDao;
    @Autowired
    private ReportDao reportDao;
    @Autowired
    private ClinicalSnapshotDao clinicalSnapshotDao;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private JdbcTemplate jdbcTemplate;

    private String adminToken;
    private String radiologistToken;
    /** Bác sĩ "BS Nguyen Van A": người chỉ định của các chỉ định mang tên này trong test (D34). */
    private String clinicianAToken;
    private Long clinicianAId;
    private Long patientId;
    private Long departmentId;
    private Long serviceItemId;
    private Long reportUserId;

    @BeforeEach
    void seed() {
        adminToken = jwtService.generateToken("admin", List.of("ADMIN"));
        radiologistToken = jwtService.generateToken("bs.cdha.tl", List.of("RADIOLOGIST"));
        clinicianAId = ClinicianAccounts.save(jdbcTemplate, "bslamsang.a", "BS Nguyen Van A");
        clinicianAToken = jwtService.generateToken("bslamsang.a", List.of("CLINICIAN"));
        reportUserId = saveAppUser("bs.cdha.tl", "BS CDHA Timeline");
        patientId = savePatient("TL000001").getId();
        departmentId = saveDepartment("KTL").getId();
        serviceItemId = saveServiceItem("CT_TL").getId();
    }

    /* ------------------------------------------------------------------ nội dung */

    @Test
    void nhieu_chi_dinh_tra_moi_nhat_truoc_kem_ca_chup_va_bao_cao_version_cao_nhat() throws Exception {
        ImagingOrder cu = saveOrder("TL-ORD-1", "BS Nguyen Van A", LocalDateTime.of(2026, 11, 1, 8, 0));
        ImagingOrder giua = saveOrder("TL-ORD-2", "BS Nguyen Van A", LocalDateTime.of(2026, 12, 1, 8, 0));
        // Cùng orderedAt với "giua" nhưng id lớn hơn: phải đứng trước (hòa thì id giảm dần).
        ImagingOrder moi = saveOrder("TL-ORD-3", "BS Nguyen Van A", LocalDateTime.of(2026, 12, 1, 8, 0));
        moi.setVisitCode("LSVV-TL-3");
        moi.setRoom("103");
        moi.setBed("103.2");
        moi.setClinicalDiagnosis("Nghi viêm phổi (du lieu gia)");
        moi.setPatientClass(PatientClass.INPATIENT);
        imagingOrderDao.save(moi);

        saveStudy("TL-ACC-1", cu.getId(), StudyStatus.SCHEDULED);
        Study giuaStudy = saveStudy("TL-ACC-2", giua.getId(), StudyStatus.APPROVED);
        saveReport(giuaStudy.getId(), 1, ReportStatus.DRAFT, "Nhap ban dau");
        saveReport(giuaStudy.getId(), 2, ReportStatus.FINAL, "Ban cuoi cung");
        Study moiStudy1 = saveStudy("TL-ACC-3A", moi.getId(), StudyStatus.READ);
        saveStudy("TL-ACC-3B", moi.getId(), StudyStatus.UNREAD);
        saveReport(moiStudy1.getId(), 1, ReportStatus.DRAFT, "Ca doc xong");

        timeline(adminToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.patient.id").value(patientId))
                .andExpect(jsonPath("$.patient.patient_code").value("TL000001"))
                .andExpect(jsonPath("$.encounters.length()").value(3))
                // thứ tự: mới nhất trước, hòa thì id giảm dần
                .andExpect(jsonPath("$.encounters[0].order_code").value("TL-ORD-3"))
                .andExpect(jsonPath("$.encounters[1].order_code").value("TL-ORD-2"))
                .andExpect(jsonPath("$.encounters[2].order_code").value("TL-ORD-1"))
                // phần đầu chỉ định
                .andExpect(jsonPath("$.encounters[0].order_id").value(moi.getId()))
                .andExpect(jsonPath("$.encounters[0].visit_code").value("LSVV-TL-3"))
                .andExpect(jsonPath("$.encounters[0].patient_class").value("INPATIENT"))
                .andExpect(jsonPath("$.encounters[0].ordering_department_name").value("Khoa KTL"))
                .andExpect(jsonPath("$.encounters[0].ordering_doctor_name").value("BS Nguyen Van A"))
                .andExpect(jsonPath("$.encounters[0].clinical_diagnosis").value("Nghi viêm phổi (du lieu gia)"))
                .andExpect(jsonPath("$.encounters[0].room").value("103"))
                .andExpect(jsonPath("$.encounters[0].bed").value("103.2"))
                .andExpect(jsonPath("$.encounters[0].clinical_restricted").value(false))
                // ca chụp theo id tăng dần, kèm modality + tên dịch vụ
                .andExpect(jsonPath("$.encounters[0].studies.length()").value(2))
                .andExpect(jsonPath("$.encounters[0].studies[0].accession_number").value("TL-ACC-3A"))
                .andExpect(jsonPath("$.encounters[0].studies[1].accession_number").value("TL-ACC-3B"))
                .andExpect(jsonPath("$.encounters[0].studies[0].modality").value("CT"))
                .andExpect(jsonPath("$.encounters[0].studies[0].service_name").value("Chup CT_TL"))
                .andExpect(jsonPath("$.encounters[0].studies[0].status").value("READ"))
                .andExpect(jsonPath("$.encounters[0].studies[0].report.version").value(1))
                .andExpect(jsonPath("$.encounters[0].studies[1].report").value(nullValue()))
                // báo cáo là phiên bản cao nhất
                .andExpect(jsonPath("$.encounters[1].studies[0].report.version").value(2))
                .andExpect(jsonPath("$.encounters[1].studies[0].report.status").value("FINAL"))
                .andExpect(jsonPath("$.encounters[1].studies[0].report.findings").value("Ban cuoi cung"))
                .andExpect(jsonPath("$.encounters[1].studies[0].report.technique").value("Ky thuat"))
                // ca chưa có báo cáo: khóa report có mặt và null
                .andExpect(jsonPath("$.encounters[2].studies[0].report").value(nullValue()));
    }

    @Test
    void chi_dinh_chua_co_ca_chup_tra_studies_rong() throws Exception {
        saveOrder("TL-ORD-1", "BS Nguyen Van A", LocalDateTime.of(2026, 11, 1, 8, 0));

        timeline(adminToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.encounters.length()").value(1))
                .andExpect(jsonPath("$.encounters[0].studies.length()").value(0));
    }

    @Test
    void benh_nhan_khong_co_chi_dinh_tra_encounters_rong() throws Exception {
        timeline(adminToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.patient.patient_code").value("TL000001"))
                .andExpect(jsonPath("$.encounters").isArray())
                .andExpect(jsonPath("$.encounters.length()").value(0));
    }

    @Test
    void khong_lan_chi_dinh_cua_benh_nhan_khac() throws Exception {
        Patient khac = savePatient("TL000002");
        ImagingOrder cuaKhac = saveOrder("TL-ORD-X", "BS Nguyen Van A", LocalDateTime.of(2026, 12, 5, 8, 0));
        cuaKhac.setPatientId(khac.getId());
        imagingOrderDao.save(cuaKhac);
        saveOrder("TL-ORD-1", "BS Nguyen Van A", LocalDateTime.of(2026, 11, 1, 8, 0));

        timeline(adminToken)
                .andExpect(jsonPath("$.encounters.length()").value(1))
                .andExpect(jsonPath("$.encounters[0].order_code").value("TL-ORD-1"));
    }

    @Test
    void khong_tim_thay_benh_nhan_tra_404() throws Exception {
        mockMvc.perform(get("/patients/999999/timeline")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("PATIENT_NOT_FOUND"));
    }

    @Test
    void khong_co_token_tra_401() throws Exception {
        mockMvc.perform(get("/patients/" + patientId + "/timeline"))
                .andExpect(status().isUnauthorized());
    }

    /* ------------------------------------------------------------------ phân quyền D34 */

    @Test
    void CLINICIAN_thay_lam_sang_cua_chi_dinh_minh_va_bi_giau_lam_sang_cua_nguoi_khac() throws Exception {
        ImagingOrder cuaMinh = saveOrder("TL-ORD-1", "BS Nguyen Van A", LocalDateTime.of(2026, 11, 1, 8, 0));
        ImagingOrder cuaNguoiKhac = saveOrder("TL-ORD-2", "BS Khac", LocalDateTime.of(2026, 12, 1, 8, 0));
        saveSnapshot(cuaMinh.getId(), PAYLOAD_A);
        saveSnapshot(cuaNguoiKhac.getId(), PAYLOAD_B);
        Study study = saveStudy("TL-ACC-2", cuaNguoiKhac.getId(), StudyStatus.READ);
        saveReport(study.getId(), 1, ReportStatus.DRAFT, "Van thay bao cao");

        timeline(clinicianAToken)
                .andExpect(status().isOk())
                // chỉ định của người khác (mới hơn nên đứng đầu): vẫn thấy đầu phiếu + ca + báo cáo, mất lâm sàng
                .andExpect(jsonPath("$.encounters[0].order_code").value("TL-ORD-2"))
                .andExpect(jsonPath("$.encounters[0].clinical_restricted").value(true))
                .andExpect(jsonPath("$.encounters[0].clinical").value(nullValue()))
                .andExpect(jsonPath("$.encounters[0].studies[0].report.findings").value("Van thay bao cao"))
                // chỉ định của chính mình: thấy lâm sàng nguyên payload
                .andExpect(jsonPath("$.encounters[1].order_code").value("TL-ORD-1"))
                .andExpect(jsonPath("$.encounters[1].clinical_restricted").value(false))
                .andExpect(jsonPath("$.encounters[1].clinical.version_no").value(1))
                .andExpect(jsonPath("$.encounters[1].clinical.source").value("SEED"))
                .andExpect(jsonPath("$.encounters[1].clinical.payload.overview['Lý do khám']").value("Đau đầu"));
    }

    @Test
    void CLINICIAN_khac_nguoi_chi_dinh_khong_thay_lam_sang_nao() throws Exception {
        ClinicianAccounts.save(jdbcTemplate, "bslamsang.khac", "BS Khac Hoan Toan");
        String token = jwtService.generateToken("bslamsang.khac", List.of("CLINICIAN"));
        ImagingOrder order = saveOrder("TL-ORD-1", "BS Nguyen Van A", LocalDateTime.of(2026, 11, 1, 8, 0));
        saveSnapshot(order.getId(), PAYLOAD_A);

        timeline(token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.encounters[0].clinical_restricted").value(true))
                .andExpect(jsonPath("$.encounters[0].clinical").value(nullValue()));
    }

    /** Trùng họ tên với người chỉ định cũng không thấy: D34 so theo tài khoản. */
    @Test
    void CLINICIAN_trung_ten_nguoi_chi_dinh_khong_thay_lam_sang() throws Exception {
        ClinicianAccounts.save(jdbcTemplate, "bslamsang.trungten", "BS Nguyen Van A");
        String token = jwtService.generateToken("bslamsang.trungten", List.of("CLINICIAN"));
        ImagingOrder order = saveOrder("TL-ORD-1", "BS Nguyen Van A", LocalDateTime.of(2026, 11, 1, 8, 0));
        saveSnapshot(order.getId(), PAYLOAD_A);

        timeline(token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.encounters[0].clinical_restricted").value(true))
                .andExpect(jsonPath("$.encounters[0].clinical").value(nullValue()));
    }

    @Test
    void CLINICIAN_dung_nguoi_chi_dinh_nhung_chua_co_snapshot_thi_clinical_null_va_khong_bi_han_che() throws Exception {
        saveOrder("TL-ORD-1", "BS Nguyen Van A", LocalDateTime.of(2026, 11, 1, 8, 0));

        timeline(clinicianAToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.encounters[0].clinical_restricted").value(false))
                .andExpect(jsonPath("$.encounters[0].clinical").value(nullValue()));
    }

    @Test
    void RADIOLOGIST_va_ADMIN_thay_lam_sang_cua_moi_chi_dinh() throws Exception {
        ImagingOrder a = saveOrder("TL-ORD-1", "BS Nguyen Van A", LocalDateTime.of(2026, 11, 1, 8, 0));
        ImagingOrder b = saveOrder("TL-ORD-2", "BS Khac", LocalDateTime.of(2026, 12, 1, 8, 0));
        saveSnapshot(a.getId(), PAYLOAD_A);
        saveSnapshot(b.getId(), PAYLOAD_B);

        for (String token : List.of(radiologistToken, adminToken)) {
            timeline(token)
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.encounters[0].clinical_restricted").value(false))
                    .andExpect(jsonPath("$.encounters[0].clinical.payload.overview['Lý do khám']").value("Ho kéo dài"))
                    .andExpect(jsonPath("$.encounters[1].clinical_restricted").value(false))
                    .andExpect(jsonPath("$.encounters[1].clinical.payload.overview['Lý do khám']").value("Đau đầu"));
        }
    }

    /* ------------------------------------------------------------------ audit */

    @Test
    void moi_lan_goi_ghi_mot_dong_audit_READ_PATIENT_co_patient_id() throws Exception {
        saveOrder("TL-ORD-1", "BS Nguyen Van A", LocalDateTime.of(2026, 11, 1, 8, 0));

        assertThat(countAudit()).isZero();
        timeline(adminToken).andExpect(status().isOk());
        assertThat(countAudit()).isEqualTo(1);
        timeline(clinicianAToken).andExpect(status().isOk());
        assertThat(countAudit()).isEqualTo(2);
    }

    /* ------------------------------------------------------------------ hỗ trợ */

    private int countAudit() {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'READ' AND entity_type = 'PATIENT' "
                        + "AND patient_id = ? AND entity_id = ?", Integer.class, patientId, patientId);
        return count == null ? 0 : count;
    }

    /* ------------------------------------------------------------------ has_image (nút "Xem ảnh") */

    @Test
    void has_image_phan_anh_anh_that_trong_pacs_chu_khong_chi_trang_thai_ca() throws Exception {
        ImagingOrder order = saveOrder("TL-IMG-1", "BS Nguyen Van A", LocalDateTime.of(2026, 12, 1, 8, 0));
        saveStudyWithUid("TL-IMG-A", order.getId(), StudyStatus.UNREAD, "1.2.3.100");  // có ảnh thật
        saveStudyWithUid("TL-IMG-B", order.getId(), StudyStatus.UNREAD, "1.2.3.200");  // UID giả, PACS không có
        saveStudy("TL-IMG-C", order.getId(), StudyStatus.SCHEDULED);                   // chưa có UID
        when(pacsGateway.studyExists("1.2.3.100")).thenReturn(true);
        when(pacsGateway.studyExists("1.2.3.200")).thenReturn(false);

        String body = timeline(adminToken).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var studies = new com.fasterxml.jackson.databind.ObjectMapper().readTree(body).at("/encounters/0/studies");
        java.util.Map<String, String> byAccession = new java.util.HashMap<>();
        studies.forEach(st -> byAccession.put(st.get("accession_number").asText(), String.valueOf(st.get("has_image"))));
        assertThat(byAccession).containsEntry("TL-IMG-A", "true").containsEntry("TL-IMG-B", "false")
                .containsEntry("TL-IMG-C", "false");
    }

    @Test
    void pacs_khong_tra_loi_thi_bo_has_image_chu_khong_loi_ca_man_hinh() throws Exception {
        ImagingOrder order = saveOrder("TL-IMG-2", "BS Nguyen Van A", LocalDateTime.of(2026, 12, 1, 8, 0));
        saveStudyWithUid("TL-IMG-D", order.getId(), StudyStatus.READ, "1.2.3.300");
        when(pacsGateway.studyExists(anyString())).thenReturn(null);

        timeline(adminToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.encounters[0].studies[0].accession_number").value("TL-IMG-D"))
                .andExpect(jsonPath("$.encounters[0].studies[0].has_image").doesNotExist());
    }

    private Study saveStudyWithUid(String accessionNumber, Long orderId, StudyStatus status, String uid) {
        Study study = saveStudy(accessionNumber, orderId, status);
        study.setStudyInstanceUid(uid);
        return studyDao.save(study);
    }

    private ResultActions timeline(String token) throws Exception {
        return mockMvc.perform(get("/patients/" + patientId + "/timeline")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
    }

    private ImagingOrder saveOrder(String orderCode, String orderingDoctorName, LocalDateTime orderedAt) {
        ImagingOrder order = new ImagingOrder();
        order.setOrderCode(orderCode);
        order.setPatientId(patientId);
        order.setSource(OrderSource.MANUAL);
        order.setSyncStatus(SyncStatus.NOT_SYNCED);
        order.setOrderingDepartmentId(departmentId);
        order.setOrderingDoctorName(orderingDoctorName);
        order.setOrderingDoctorUserId("BS Nguyen Van A".equals(orderingDoctorName) ? clinicianAId : null);
        order.setPatientClass(PatientClass.OUTPATIENT);
        order.setOrderedAt(orderedAt);
        LocalDateTime now = LocalDateTime.now();
        order.setCreatedAt(now);
        order.setUpdatedAt(now);
        return imagingOrderDao.save(order);
    }

    private Study saveStudy(String accessionNumber, Long orderId, StudyStatus status) {
        Study study = new Study();
        study.setAccessionNumber(accessionNumber);
        study.setOrderId(orderId);
        study.setServiceItemId(serviceItemId);
        study.setStatus(status);
        LocalDateTime now = LocalDateTime.now();
        study.setScheduledAt(now);
        study.setCreatedAt(now);
        study.setUpdatedAt(now);
        return studyDao.save(study);
    }

    private void saveReport(Long studyId, int version, ReportStatus status, String findings) {
        Report report = new Report();
        report.setStudyId(studyId);
        report.setVersion(version);
        report.setStatus(status);
        report.setOrigin(ReportOrigin.MANUAL);
        report.setTechnique("Ky thuat");
        report.setFindings(findings);
        report.setCreatedByUserId(reportUserId);
        report.setCreatedAt(LocalDateTime.now());
        reportDao.save(report);
    }

    private void saveSnapshot(Long orderId, String payloadJson) {
        ClinicalSnapshot snapshot = new ClinicalSnapshot();
        snapshot.setOrderId(orderId);
        snapshot.setPayload(payloadJson);
        snapshot.setFetchedAt(LocalDateTime.now());
        snapshot.setSource(SnapshotSource.SEED);
        clinicalSnapshotDao.save(snapshot);
    }

    private Long saveAppUser(String username, String fullName) {
        jdbcTemplate.update(
                "INSERT INTO app_user (username, password_hash, full_name, email) VALUES (?, ?, ?, ?)",
                username, "khong-dung-trong-test", fullName, username + "@vr-ris.local");
        return jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = ?", Long.class, username);
    }

    private Patient savePatient(String code) {
        Patient p = new Patient();
        p.setPatientCode(code);
        p.setFullName("Benh nhan " + code);
        p.setDateOfBirth(LocalDate.of(1970, 1, 1));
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
