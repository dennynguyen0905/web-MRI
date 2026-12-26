package com.vrris.pacs.rest;

import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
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
import com.vrris.pacs.enums.PrintSection;
import com.vrris.pacs.enums.ReportOrigin;
import com.vrris.pacs.enums.ReportStatus;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.enums.SyncStatus;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Report;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.model.Study;
import com.vrris.pacs.security.JwtService;
import com.vrris.pacs.support.AbstractIntegrationTest;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * /patients/{id}/print-documents và /print-events (Task 5). Cùng mẫu với StudyControllerTest:
 * MockMvc thật qua filter chain JWT thực, MySQL thực qua Testcontainers. Font của phiếu đóng gói sẵn
 * trong ứng dụng nên các test dựng PDF luôn chạy.
 */
@Transactional
class PrintControllerTest extends AbstractIntegrationTest {

    private static final String READER_NAME = "BS. Người Đọc (test)";
    private static final String PRINTER_NAME = "KTV. Người In (test)";

    @Autowired
    private org.springframework.test.web.servlet.MockMvc mockMvc;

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
    private JwtService jwtService;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private EntityManager entityManager;

    private String radiologistToken;
    private Long readerId;
    private Long orderId;
    private Report report;
    private Long patientId;
    private Long otherPatientId;
    private Long studyId;

    @BeforeEach
    void seed() {
        radiologistToken = jwtService.generateToken("bscdha", List.of("RADIOLOGIST"));

        patientId = savePatient("TEST0001").getId();
        otherPatientId = savePatient("TEST0002").getId();
        Long departmentId = saveDepartment("K01").getId();
        Long serviceItemId = saveServiceItem("CT_SO_NAO").getId();
        orderId = saveOrder("PH20261031001", patientId, departmentId).getId();
        studyId = saveStudy("2026103100001", orderId, serviceItemId).getId();
        readerId = saveAppUser("bscdha", READER_NAME);
        report = saveReport(1, ReportStatus.APPROVED);
    }

    /**
     * Flyway trong test chỉ chạy tới V6 (xem src/test/resources/application.yml) nên bảng app_user
     * rỗng - phải tự thêm một người dùng trước khi insert report, vì report.created_by_user_id có
     * khóa ngoại tới app_user. Lúc viết test này chưa có model.AppUser nên thêm bằng SQL.
     */
    private Long saveAppUser(String username, String fullName) {
        jdbcTemplate.update(
                "INSERT INTO app_user (username, password_hash, full_name, email) VALUES (?, ?, ?, ?)",
                username, "khong-dung-trong-test", fullName, username + "@vr-ris.local");
        return jdbcTemplate.queryForObject(
                "SELECT id FROM app_user WHERE username = ?", Long.class, username);
    }

    @Test
    void tai_duoc_mot_phan_phieu_dang_pdf() throws Exception {
        mockMvc.perform(get("/patients/" + patientId + "/print-documents")
                        .param("study_id", String.valueOf(studyId))
                        .param("section", "FUNCTIONAL")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION,
                        org.hamcrest.Matchers.containsString("chan-doan-chuc-nang")));
    }

    @Test
    void phan_chua_co_du_lieu_van_tra_file_chu_khong_bao_loi() throws Exception {
        mockMvc.perform(get("/patients/" + patientId + "/print-documents")
                        .param("study_id", String.valueOf(studyId))
                        .param("section", "DRUGS")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF));
    }

    @Test
    void khong_in_duoc_ca_chup_cua_benh_nhan_khac() throws Exception {
        mockMvc.perform(get("/patients/" + otherPatientId + "/print-documents")
                        .param("study_id", String.valueOf(studyId))
                        .param("section", "FUNCTIONAL")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("STUDY_PATIENT_MISMATCH"));
    }

    @Test
    void tra_404_khi_khong_tim_thay_benh_nhan() throws Exception {
        mockMvc.perform(get("/patients/999999/print-documents")
                        .param("study_id", String.valueOf(studyId))
                        .param("section", "FUNCTIONAL")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("PATIENT_NOT_FOUND"));
    }

    @Test
    void tra_401_khi_khong_co_token() throws Exception {
        mockMvc.perform(get("/patients/" + patientId + "/print-documents")
                        .param("study_id", String.valueOf(studyId))
                        .param("section", "FUNCTIONAL"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void ghi_nhan_lan_in_bang_trinh_duyet_tra_204() throws Exception {
        mockMvc.perform(post("/patients/" + patientId + "/print-events")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"study_id\":" + studyId + ",\"sections\":[\"FUNCTIONAL\",\"LABS\"]}")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken))
                .andExpect(status().isNoContent());
    }

    @Test
    void moi_lan_in_deu_ghi_audit_log_PRINT_kem_patient_id() throws Exception {
        mockMvc.perform(get("/patients/" + patientId + "/print-documents")
                        .param("study_id", String.valueOf(studyId))
                        .param("section", "FUNCTIONAL")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken))
                .andExpect(status().isOk());

        // In là mang dữ liệu bệnh nhân ra khỏi hệ thống -> bắt buộc có dòng audit (IN-15,
        // doc/09 mục 2.2). Kiểm cả patient_id vì đó là khóa để truy vết theo bệnh nhân.
        Integer rows = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'PRINT' AND patient_id = ? "
                        + "AND entity_type = 'STUDY' AND entity_id = ? AND actor_username = 'bscdha'",
                Integer.class, patientId, studyId);

        assertThat(rows).isEqualTo(1);
    }

    @Test
    void ghi_nhan_lan_in_tra_400_khi_thieu_phan_in() throws Exception {
        mockMvc.perform(post("/patients/" + patientId + "/print-events")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"study_id\":" + studyId + ",\"sections\":[]}")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken))
                .andExpect(status().isBadRequest());
    }

    /* ------------------------------------------------- Báo cáo phải đã duyệt */

    /** NONE: chưa có báo cáo. REOPENED: đã duyệt rồi mở lại, bản hiện hành là DRAFT version 2. */
    @ParameterizedTest
    @ValueSource(strings = {"NONE", "DRAFT", "FINAL", "RETURNED", "REOPENED"})
    void bao_cao_chua_duyet_thi_ca_hai_endpoint_tra_422_va_khong_ghi_audit(String state) throws Exception {
        arrangeReport(state);

        mockMvc.perform(document("FUNCTIONAL", radiologistToken))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("PRINT_REPORT_NOT_APPROVED"));
        mockMvc.perform(printEvent("\"LABS\",\"FUNCTIONAL\""))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("PRINT_REPORT_NOT_APPROVED"));

        assertThat(printAuditRows()).isZero();
    }

    @ParameterizedTest
    @EnumSource(value = PrintSection.class, names = "FUNCTIONAL", mode = EnumSource.Mode.EXCLUDE)
    void bao_cao_chua_duyet_van_in_duoc_bon_phan_con_lai(PrintSection section) throws Exception {
        arrangeReport("DRAFT");

        String text = pdfText(section.name(), radiologistToken);
        mockMvc.perform(printEvent("\"" + section + "\"")).andExpect(status().isNoContent());

        assertThat(text).contains(squash("Chưa có dữ liệu — chờ tích hợp HIS"), squash("BÁC SĨ CHỈ ĐỊNH"), squash("BS Test"));
        assertThat(printAuditRows()).isEqualTo(2);
    }

    /* ----------------------------------------------------- Nội dung trên phiếu */

    @Test
    void nguoi_ky_la_nguoi_doc_bao_cao_chu_khong_phai_nguoi_dang_in() throws Exception {
        saveAppUser("ktv_in", PRINTER_NAME);
        String text = pdfText("FUNCTIONAL", jwtService.generateToken("ktv_in", List.of("TECHNICIAN")));

        assertThat(text).contains(squash("In bởi: " + PRINTER_NAME));
        assertThat(text.split(java.util.regex.Pattern.quote(squash(PRINTER_NAME)), -1)).hasSize(2);
        assertThat(text).contains(squash("BÁC SĨ ĐỌC KẾT QUẢ(Ký, ghi rõ họ tên)" + READER_NAME));
    }

    /** Cột DATETIME giữ giờ UTC: ghi thẳng bằng SQL để không đi qua phép đổi múi giờ của Hibernate. */
    @Test
    void thoi_gian_chi_dinh_luu_utc_in_ra_gio_viet_nam() throws Exception {
        entityManager.flush();
        jdbcTemplate.update("UPDATE imaging_order SET ordered_at = '2026-10-30 18:10:00' WHERE id = ?", orderId);
        entityManager.clear();

        assertThat(pdfText("LABS", radiologistToken)).contains(squash("Thời gian chỉ định")).contains("31/10/202601:10");
        mockMvc.perform(get("/studies/" + studyId).header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.order.ordered_at_utc").value("2026-10-30T18:10:00Z"));
    }

    /** Đường in của trình duyệt lấy tên người ký từ đây. */
    @Test
    void bao_cao_hien_hanh_tra_kem_ten_nguoi_tao() throws Exception {
        mockMvc.perform(get("/studies/" + studyId + "/reports/current")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.created_by.id").value(readerId))
                .andExpect(jsonPath("$.created_by.full_name").value(READER_NAME));
    }

    private void arrangeReport(String state) {
        switch (state) {
            case "NONE" -> {
                entityManager.flush();
                jdbcTemplate.update("DELETE FROM report WHERE study_id = ?", studyId);
                entityManager.clear();
            }
            case "REOPENED" -> saveReport(2, ReportStatus.DRAFT);
            default -> report.setStatus(ReportStatus.valueOf(state));
        }
        entityManager.flush();
    }

    private MockHttpServletRequestBuilder document(String section, String token) {
        return get("/patients/" + patientId + "/print-documents")
                .param("study_id", String.valueOf(studyId))
                .param("section", section)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
    }

    private MockHttpServletRequestBuilder printEvent(String sections) {
        return post("/patients/" + patientId + "/print-events")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"study_id\":" + studyId + ",\"sections\":[" + sections + "]}")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologistToken);
    }

    /** Chữ trên trang đầu của file PDF, bỏ hết khoảng trắng vì vị trí ngắt dòng không phải điều cần kiểm. */
    private String pdfText(String section, String token) throws Exception {
        byte[] pdf = mockMvc.perform(document(section, token))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        PdfReader reader = new PdfReader(pdf);
        String text = new PdfTextExtractor(reader).getTextFromPage(1);
        reader.close();
        return squash(text);
    }

    private static String squash(String text) {
        return text.replaceAll("\\s+", "");
    }

    private Integer printAuditRows() {
        entityManager.flush();
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action = 'PRINT' AND patient_id = ?", Integer.class, patientId);
    }

    /* ------------------------------------------------------------------ Seed */

    private Report saveReport(int version, ReportStatus reportStatus) {
        Report saved = new Report();
        saved.setStudyId(studyId);
        saved.setVersion(version);
        saved.setStatus(reportStatus);
        saved.setOrigin(ReportOrigin.MANUAL);
        saved.setTechnique("CT so nao khong tiem thuoc (du lieu gia).");
        saved.setConclusion("Chua phat hien bat thuong (du lieu gia).");
        saved.setCreatedByUserId(readerId);
        saved.setCreatedAt(LocalDateTime.now());
        return reportDao.save(saved);
    }

    private Study saveStudy(String accessionNumber, Long orderId, Long serviceItemId) {
        Study study = new Study();
        study.setAccessionNumber(accessionNumber);
        study.setOrderId(orderId);
        study.setServiceItemId(serviceItemId);
        study.setStatus(StudyStatus.READ);
        LocalDateTime now = LocalDateTime.now();
        study.setScheduledAt(now);
        study.setCreatedAt(now);
        study.setUpdatedAt(now);
        return studyDao.save(study);
    }

    private ImagingOrder saveOrder(String orderCode, Long patientId, Long departmentId) {
        ImagingOrder order = new ImagingOrder();
        order.setOrderCode(orderCode);
        order.setPatientId(patientId);
        order.setSource(OrderSource.MANUAL);
        order.setSyncStatus(SyncStatus.NOT_SYNCED);
        order.setOrderingDepartmentId(departmentId);
        order.setOrderingDoctorName("BS Test");
        order.setPatientClass(PatientClass.OUTPATIENT);
        LocalDateTime now = LocalDateTime.now();
        order.setOrderedAt(now);
        order.setCreatedAt(now);
        order.setUpdatedAt(now);
        return imagingOrderDao.save(order);
    }

    private Patient savePatient(String code) {
        Patient p = new Patient();
        p.setPatientCode(code);
        p.setFullName("Benh nhan " + code);
        p.setDateOfBirth(LocalDate.of(1958, 3, 15));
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
