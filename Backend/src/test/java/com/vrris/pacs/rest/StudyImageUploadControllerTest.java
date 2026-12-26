package com.vrris.pacs.rest;

import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.ImagingOrderDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dao.ServiceItemDao;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.enums.DepartmentType;
import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;
import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.enums.OrderSource;
import com.vrris.pacs.enums.PatientClass;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.enums.SyncStatus;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.integration.PacsGateway;
import com.vrris.pacs.integration.PacsGateway.StoredInstance;
import com.vrris.pacs.integration.PacsGateway.StudyIdentity;
import com.vrris.pacs.integration.PacsRejectedException;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.model.Study;
import com.vrris.pacs.security.JwtService;
import com.vrris.pacs.support.AbstractIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.LocalDateTime;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * POST /studies/{id}/images: tải ảnh DICOM lên PACS qua RIS (doc/07 mục 5.3). PACS (Orthanc) được thay
 * bằng PacsGateway giả; MySQL là thật qua Testcontainers.
 */
@Transactional
class StudyImageUploadControllerTest extends AbstractIntegrationTest {

    private static final String UID = "1.2.826.0.1.3680043.8.498.10000001";

    @Autowired
    private MockMvc mockMvc;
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
    private JwtService jwtService;
    @Autowired
    private JdbcTemplate jdbcTemplate;

    @MockBean
    private PacsGateway pacsGateway;

    private String technicianToken;
    private Long studyId;
    private Long orderId;
    private Long serviceItemId;

    @BeforeEach
    void seed() {
        technicianToken = jwtService.generateToken("ktv", List.of("TECHNICIAN"));

        Patient patient = new Patient();
        patient.setPatientCode("BN0001");
        patient.setFullName("Benh nhan test");
        patient.setDobPrecision(DobPrecision.DAY);
        patient.setGender(Gender.U);
        patient.setCreatedAt(LocalDateTime.now());
        patient.setUpdatedAt(LocalDateTime.now());
        patient = patientDao.save(patient);

        Department department = new Department();
        department.setCode("K01");
        department.setName("Khoa K01");
        department.setType(DepartmentType.KHOA);
        department.setSortOrder(1);
        department.setIsActive(true);
        department = departmentDao.save(department);

        ServiceItem item = new ServiceItem();
        item.setCode("MRI_SO_NAO");
        item.setName("Chup MRI so nao");
        item.setModality(Modality.MR);
        item.setIsActive(true);
        serviceItemId = serviceItemDao.save(item).getId();

        ImagingOrder order = new ImagingOrder();
        order.setOrderCode("PH20261212001");
        order.setPatientId(patient.getId());
        order.setSource(OrderSource.MANUAL);
        order.setSyncStatus(SyncStatus.NOT_SYNCED);
        order.setOrderingDepartmentId(department.getId());
        order.setOrderingDoctorName("BS Test");
        order.setPatientClass(PatientClass.OUTPATIENT);
        order.setOrderedAt(LocalDateTime.now());
        order.setCreatedAt(LocalDateTime.now());
        order.setUpdatedAt(LocalDateTime.now());
        orderId = imagingOrderDao.save(order).getId();

        studyId = saveStudy("2026121200001", StudyStatus.SCHEDULED).getId();
    }

    @Test
    void ktv_tai_hai_anh_khop_ca_thi_gan_uid_va_dem_dung() throws Exception {
        stubPacs("pacs-1", new StudyIdentity(UID, "2026121200001", "BN0001"), "series-1", "series-1");

        mockMvc.perform(upload(studyId, dicom("a.dcm"), dicom("b.dcm")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.study_id").value(studyId))
                .andExpect(jsonPath("$.study_instance_uid").value(UID))
                .andExpect(jsonPath("$.instances_received").value(2))
                .andExpect(jsonPath("$.series_received").value(1))
                .andExpect(jsonPath("$.pacs_series_ids.length()").value(1))
                .andExpect(jsonPath("$.rejected.length()").value(0))
                .andExpect(jsonPath("$.study_status").value("SCHEDULED"));

        // Tải ảnh KHÔNG tự chuyển trạng thái (T2 là bước người dùng bấm), chỉ gắn UID.
        Study saved = studyDao.findById(studyId).orElseThrow();
        assertThat(saved.getStudyInstanceUid()).isEqualTo(UID);
        assertThat(saved.getStatus()).isEqualTo(StudyStatus.SCHEDULED);
        assertThat(count("identity_conflict")).isZero();
    }

    @Test
    void lech_accession_thi_khong_gan_ca_va_ghi_identity_conflict_mot_lan() throws Exception {
        stubPacs("pacs-1", new StudyIdentity(UID, "KHAC-ACC", "BN0001"), "series-1");

        mockMvc.perform(upload(studyId, dicom("a.dcm")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.study_instance_uid").doesNotExist())
                .andExpect(jsonPath("$.instances_received").value(0))
                .andExpect(jsonPath("$.rejected.length()").value(1))
                .andExpect(jsonPath("$.rejected[0].filename").value("a.dcm"));

        assertThat(studyDao.findById(studyId).orElseThrow().getStudyInstanceUid()).isNull();
        assertThat(jdbcTemplate.queryForMap(
                "SELECT source, field_name, ris_value, his_value, resolution, order_id, patient_id FROM identity_conflict"))
                .containsEntry("source", "MANUAL")
                .containsEntry("field_name", "accession_number")
                .containsEntry("ris_value", "2026121200001")
                .containsEntry("his_value", "KHAC-ACC")
                .containsEntry("resolution", "PENDING");

        // Tải lại cùng file: đã có dòng PENDING giống hệt thì không ghi trùng (doc/04 mục 4).
        mockMvc.perform(upload(studyId, dicom("a.dcm"))).andExpect(status().isOk());
        assertThat(count("identity_conflict")).isEqualTo(1);
    }

    @Test
    void lech_ma_benh_nhan_ghi_conflict_patient_code() throws Exception {
        stubPacs("pacs-1", new StudyIdentity(UID, "2026121200001", "BN-NGUOI-KHAC"), "series-1");

        mockMvc.perform(upload(studyId, dicom("a.dcm"))).andExpect(status().isOk());

        assertThat(jdbcTemplate.queryForObject(
                "SELECT his_value FROM identity_conflict WHERE field_name = 'patient_code'", String.class))
                .isEqualTo("BN-NGUOI-KHAC");
    }

    @Test
    void ca_da_co_uid_thi_tai_them_chuoi_cung_uid_van_khop() throws Exception {
        Study study = studyDao.findById(studyId).orElseThrow();
        study.setStudyInstanceUid(UID);
        studyDao.save(study);
        stubPacs("pacs-1", new StudyIdentity(UID, "2026121200001", "BN0001"), "series-2");

        mockMvc.perform(upload(studyId, dicom("c.dcm")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.instances_received").value(1))
                .andExpect(jsonPath("$.study_instance_uid").value(UID));
    }

    @Test
    void file_khong_phai_dicom_thi_nam_trong_rejected_khong_do_ca_lan_tai() throws Exception {
        when(pacsGateway.storeInstance(any(), anyLong()))
                .thenThrow(new PacsRejectedException("Không phải file DICOM hợp lệ (PACS từ chối)"))
                .thenReturn(new StoredInstance("pacs-1", "series-1", false));
        when(pacsGateway.getStudyIdentity("pacs-1")).thenReturn(new StudyIdentity(UID, "2026121200001", "BN0001"));

        mockMvc.perform(upload(studyId, dicom("hong.txt"), dicom("tot.dcm")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.instances_received").value(1))
                .andExpect(jsonPath("$.rejected.length()").value(1))
                .andExpect(jsonPath("$.rejected[0].filename").value("hong.txt"));
    }

    @Test
    void khong_co_file_dicom_hop_le_nao_tra_422() throws Exception {
        when(pacsGateway.storeInstance(any(), anyLong())).thenThrow(new PacsRejectedException("khong hop le"));

        mockMvc.perform(upload(studyId, dicom("hong.txt")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("NO_VALID_DICOM"));
    }

    @Test
    void zip_duoc_mo_va_bo_qua_file_an_cua_he_dieu_hanh() throws Exception {
        stubPacs("pacs-1", new StudyIdentity(UID, "2026121200001", "BN0001"), "series-1", "series-1");

        MockMultipartFile zip = new MockMultipartFile("files", "chuoi.zip", "application/zip", zipOf(
                "IM_0001", "IM_0002", "__MACOSX/._IM_0001", "thu-muc/.DS_Store"));

        mockMvc.perform(multipart("/studies/{id}/images", studyId).file(zip)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.instances_received").value(2));
        verify(pacsGateway, times(2)).storeInstance(any(), anyLong());
    }

    @Test
    void ca_da_huy_tra_409() throws Exception {
        Study study = studyDao.findById(studyId).orElseThrow();
        study.setStatus(StudyStatus.CANCELLED);
        studyDao.save(study);

        mockMvc.perform(upload(studyId, dicom("a.dcm")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STUDY_CANCELLED"));
    }

    @Test
    void uid_da_gan_cho_ca_khac_tra_409() throws Exception {
        Study other = saveStudy("2026121200002", StudyStatus.UNREAD);
        other.setStudyInstanceUid(UID);
        studyDao.save(other);
        stubPacs("pacs-1", new StudyIdentity(UID, "2026121200001", "BN0001"), "series-1");

        mockMvc.perform(upload(studyId, dicom("a.dcm")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STUDY_INSTANCE_UID_DUPLICATE"));
    }

    @Test
    void khong_goi_duoc_pacs_tra_502() throws Exception {
        when(pacsGateway.storeInstance(any(), anyLong()))
                .thenThrow(new ApiException(HttpStatus.BAD_GATEWAY, "PACS_UNAVAILABLE", "Orthanc khong tra loi"));

        mockMvc.perform(upload(studyId, dicom("a.dcm")))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("PACS_UNAVAILABLE"));
    }

    @Test
    void ca_khong_ton_tai_tra_404() throws Exception {
        mockMvc.perform(upload(999_999L, dicom("a.dcm")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("STUDY_NOT_FOUND"));
    }

    @Test
    void chi_ktv_duoc_tai_anh_admin_va_bac_si_bi_403() throws Exception {
        for (String role : List.of("ADMIN", "CLINICIAN", "RADIOLOGIST", "APPROVER")) {
            mockMvc.perform(multipart("/studies/{id}/images", studyId).file(dicom("a.dcm"))
                            .header(HttpHeaders.AUTHORIZATION, "Bearer "
                                    + jwtService.generateToken("u_" + role, List.of(role))))
                    .andExpect(status().isForbidden());
        }
    }

    @Test
    void khong_co_token_tra_401() throws Exception {
        mockMvc.perform(multipart("/studies/{id}/images", studyId).file(dicom("a.dcm")))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void thieu_phan_files_tra_400_khong_phai_500() throws Exception {
        mockMvc.perform(multipart("/studies/{id}/images", studyId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    /* ---------------------------------------------------------------- Tiện ích */

    private MockMultipartHttpServletRequestBuilder upload(Long id, MockMultipartFile... files) {
        MockMultipartHttpServletRequestBuilder request = multipart("/studies/{id}/images", id);
        for (MockMultipartFile file : files) {
            request.file(file);
        }
        request.header(HttpHeaders.AUTHORIZATION, "Bearer " + technicianToken);
        return request;
    }

    private static MockMultipartFile dicom(String name) {
        return new MockMultipartFile("files", name, "application/dicom", new byte[]{1, 2, 3, 4});
    }

    /** Mọi file đẩy vào đều trả về cùng một study PACS; series lần lượt theo danh sách. */
    private void stubPacs(String pacsStudyId, StudyIdentity identity, String... seriesPerFile) {
        StoredInstance[] results = new StoredInstance[seriesPerFile.length];
        for (int i = 0; i < seriesPerFile.length; i++) {
            results[i] = new StoredInstance(pacsStudyId, seriesPerFile[i], false);
        }
        var stub = when(pacsGateway.storeInstance(any(), anyLong())).thenReturn(results[0],
                java.util.Arrays.copyOfRange(results, 1, results.length));
        assertThat(stub).isNotNull();
        when(pacsGateway.getStudyIdentity(pacsStudyId)).thenReturn(identity);
    }

    private static byte[] zipOf(String... names) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            for (String name : names) {
                zip.putNextEntry(new ZipEntry(name));
                zip.write(new byte[]{9, 9, 9});
                zip.closeEntry();
            }
        }
        return bytes.toByteArray();
    }

    private Study saveStudy(String accession, StudyStatus status) {
        Study study = new Study();
        study.setAccessionNumber(accession);
        study.setOrderId(orderId);
        study.setServiceItemId(serviceItemId);
        study.setStatus(status);
        study.setScheduledAt(LocalDateTime.now());
        study.setCreatedAt(LocalDateTime.now());
        study.setUpdatedAt(LocalDateTime.now());
        return studyDao.save(study);
    }

    private long count(String table) {
        return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM " + table, Long.class);
    }
}
