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
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.model.Study;
import com.vrris.pacs.security.JwtService;
import com.vrris.pacs.security.ViewerAccessCookie;
import com.vrris.pacs.support.AbstractIntegrationTest;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Cổng ảnh công khai (deploy/docker/viewer-gateway.conf) dựa hoàn toàn vào các luật ở đây. */
@Transactional
class ViewerAccessControllerTest extends AbstractIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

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

    private Long withoutImagesId;
    private Long firstStudyId;
    private Long secondStudyId;
    private String firstUid;
    private String secondUid;
    private String token;

    @BeforeEach
    void seedTwoStudies() {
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
        Long serviceItemId = serviceItemDao.save(item).getId();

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
        Long orderId = imagingOrderDao.save(order).getId();

        firstUid = "1.2.826.0.1.3680043.8.498.990001";
        secondUid = "1.2.826.0.1.3680043.8.498.990002";
        firstStudyId = saveStudy("2026122600001", firstUid, orderId, serviceItemId);
        secondStudyId = saveStudy("2026122600002", secondUid, orderId, serviceItemId);
        withoutImagesId = saveStudy("2026122600003", null, orderId, serviceItemId);
        token = jwtService.generateToken("bscdha", List.of("RADIOLOGIST"));
    }

    @Test
    void khong_co_cookie_thi_401_ke_ca_file_tinh() throws Exception {
        mockMvc.perform(get("/viewer-access")).andExpect(status().isUnauthorized());
        check(null, firstUid).andExpect(status().isUnauthorized());
    }

    @Test
    void chi_xem_duoc_ca_da_mo_tu_ris() throws Exception {
        Cookie granted = openStudy(firstStudyId, token, null);

        check(granted, firstUid).andExpect(status().isNoContent());
        check(granted, null).andExpect(status().isNoContent());
        check(granted, secondUid).andExpect(status().isForbidden());
    }

    @Test
    void mo_ca_thu_hai_thi_ca_dau_van_xem_duoc() throws Exception {
        Cookie first = openStudy(firstStudyId, token, null);
        Cookie both = openStudy(secondStudyId, token, first);

        check(both, firstUid).andExpect(status().isNoContent());
        check(both, secondUid).andExpect(status().isNoContent());
    }

    @Test
    void nguoi_khac_dang_nhap_tren_cung_may_khong_thua_huong_ca_cua_nguoi_truoc() throws Exception {
        Cookie first = openStudy(firstStudyId, token, null);
        Cookie other = openStudy(secondStudyId, jwtService.generateToken("bslamsang", List.of("CLINICIAN")), first);

        check(other, secondUid).andExpect(status().isNoContent());
        check(other, firstUid).andExpect(status().isForbidden());
    }

    @Test
    void hai_loai_token_khong_thay_duoc_cho_nhau() throws Exception {
        Cookie granted = openStudy(firstStudyId, token, null);

        // Lấy được cookie xem ảnh cũng không gọi được API.
        mockMvc.perform(get("/studies").header(HttpHeaders.AUTHORIZATION, "Bearer " + granted.getValue()))
                .andExpect(status().isUnauthorized());
        // Token API không mở được cổng ảnh, dù đặt ở header hay ở cookie.
        mockMvc.perform(get("/viewer-access").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isUnauthorized());
        check(new Cookie(ViewerAccessCookie.COOKIE_NAME, token), firstUid).andExpect(status().isUnauthorized());
    }

    @Test
    void cookie_sua_noi_dung_hoac_ky_bang_khoa_khac_thi_401() throws Exception {
        String forged = new JwtService("khoa-khac-dung-de-gia-mao-token-xem-anh-32b", 15)
                .generateToken("admin", List.of("ADMIN"));
        check(new Cookie(ViewerAccessCookie.COOKIE_NAME, forged), firstUid).andExpect(status().isUnauthorized());
        check(new Cookie(ViewerAccessCookie.COOKIE_NAME, "khong-phai-jwt"), firstUid).andExpect(status().isUnauthorized());
    }

    @Test
    void cookie_khong_doc_duoc_bang_js_va_chi_gui_cung_trang() throws Exception {
        String setCookie = mockMvc.perform(get("/studies/" + firstStudyId + "/viewer-link")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                        .header("X-Forwarded-Proto", "https"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getHeader(HttpHeaders.SET_COOKIE);
        assertThat(setCookie).contains("HttpOnly", "SameSite=Strict", "Secure", "Path=/").doesNotContain("Max-Age");
    }

    @Test
    void ca_chua_co_anh_thi_khong_cap_cookie() throws Exception {
        mockMvc.perform(get("/studies/" + withoutImagesId + "/viewer-link")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
    }

    @Test
    void dang_xuat_thi_xoa_quyen_xem_anh() throws Exception {
        mockMvc.perform(post("/auth/logout").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isNoContent())
                .andExpect(cookie().maxAge(ViewerAccessCookie.COOKIE_NAME, 0))
                .andExpect(cookie().value(ViewerAccessCookie.COOKIE_NAME, ""));
    }

    private Long saveStudy(String accessionNumber, String uid, Long orderId, Long serviceItemId) {
        Study study = new Study();
        study.setOrderId(orderId);
        study.setAccessionNumber(accessionNumber);
        study.setServiceItemId(serviceItemId);
        study.setStudyInstanceUid(uid);
        study.setStatus(StudyStatus.APPROVED);
        study.setScheduledAt(LocalDateTime.now());
        study.setCreatedAt(LocalDateTime.now());
        study.setUpdatedAt(LocalDateTime.now());
        return studyDao.save(study).getId();
    }

    private Cookie openStudy(Long studyId, String apiToken, Cookie current) throws Exception {
        var request = get("/studies/" + studyId + "/viewer-link").header(HttpHeaders.AUTHORIZATION, "Bearer " + apiToken);
        if (current != null) {
            request.cookie(current);
        }
        Cookie granted = mockMvc.perform(request).andExpect(status().isOk())
                .andReturn().getResponse().getCookie(ViewerAccessCookie.COOKIE_NAME);
        assertThat(granted).isNotNull();
        return granted;
    }

    private ResultActions check(Cookie granted, String studyUid) throws Exception {
        var request = get("/viewer-access");
        if (granted != null) {
            request.cookie(granted);
        }
        if (studyUid != null) {
            request.header(ViewerAccessController.STUDY_HEADER, studyUid);
        }
        return mockMvc.perform(request);
    }
}
