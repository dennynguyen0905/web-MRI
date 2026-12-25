package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dao.DailySequenceDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.DeviceDao;
import com.vrris.pacs.dao.ImagingOrderDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dao.ReportDao;
import com.vrris.pacs.dao.ServiceItemDao;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.dao.StudyLookupDao;
import com.vrris.pacs.dto.request.StudyCreateRequest;
import com.vrris.pacs.dto.request.StudyUpdateRequest;
import com.vrris.pacs.dto.request.WorklistFilterRequest;
import com.vrris.pacs.dto.response.StudyDetailResponse;
import com.vrris.pacs.dto.response.StudyPageResponse;
import com.vrris.pacs.dto.response.StudyResponse;
import com.vrris.pacs.dto.response.ViewerLinkResponse;
import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.enums.WorklistTimeField;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.mapper.DepartmentMapperImpl;
import com.vrris.pacs.mapper.DeviceMapperImpl;
import com.vrris.pacs.mapper.ImagingOrderMapperImpl;
import com.vrris.pacs.mapper.PatientMapperImpl;
import com.vrris.pacs.mapper.ReportMapperImpl;
import com.vrris.pacs.mapper.ServiceItemMapperImpl;
import com.vrris.pacs.mapper.StudyMapperImpl;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Device;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.model.Study;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Phủ các nhánh worklist, chi tiết ca, deep-link OHIF và sửa ca của StudyServiceImpl bằng mock DAO. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class StudyServiceImplBranchTest {

    @Mock
    private StudyDao studyDao;
    @Mock
    private ImagingOrderDao imagingOrderDao;
    @Mock
    private ServiceItemDao serviceItemDao;
    @Mock
    private DeviceDao deviceDao;
    @Mock
    private DepartmentDao departmentDao;
    @Mock
    private PatientDao patientDao;
    @Mock
    private ReportDao reportDao;
    @Mock
    private AppUserDao appUserDao;
    @Mock
    private DailySequenceDao dailySequenceDao;
    @Mock
    private StudyLookupDao studyLookupDao;

    private StudyServiceImpl service;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(Instant.parse("2026-12-08T03:00:00Z"), ZoneOffset.UTC);
        service = new StudyServiceImpl(studyDao, imagingOrderDao, serviceItemDao, deviceDao, departmentDao,
                patientDao, reportDao, appUserDao, dailySequenceDao, studyLookupDao, new StudyMapperImpl(),
                new ImagingOrderMapperImpl(), new ServiceItemMapperImpl(), new DeviceMapperImpl(),
                new DepartmentMapperImpl(), new PatientMapperImpl(), new ReportMapperImpl(), clock);
        when(studyDao.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(reportDao.findCurrentByStudyId(anyLong())).thenReturn(Optional.empty());
        when(departmentDao.findAll()).thenReturn(List.of());
        when(deviceDao.findAll()).thenReturn(List.of());
        when(serviceItemDao.findAll()).thenReturn(List.of());
        when(appUserDao.findAll()).thenReturn(List.of());
        when(appUserDao.findById(anyLong())).thenReturn(Optional.empty());
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private static void loginAs(String role) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                "user", null, List.of(new SimpleGrantedAuthority("ROLE_" + role))));
    }

    private static void assertApi(ThrowingCallable call, HttpStatus status, String code) {
        assertThatThrownBy(call)
                .isInstanceOf(ApiException.class)
                .satisfies(e -> {
                    ApiException ex = (ApiException) e;
                    assertThat(ex.getStatus()).isEqualTo(status);
                    assertThat(ex.getCode()).isEqualTo(code);
                });
    }

    private static WorklistFilterRequest filter(String tab, List<String> status, String timeField,
                                                List<Long> departmentIds) {
        return new WorklistFilterRequest(tab, status, departmentIds, null, null, null, timeField,
                null, null, null, null, null, null);
    }

    private static Study study(long id, Long orderId, StudyStatus status) {
        Study s = new Study();
        s.setId(id);
        s.setOrderId(orderId);
        s.setServiceItemId(1L);
        s.setStatus(status);
        s.setAccessionNumber("CT2612080001");
        return s;
    }

    private static ImagingOrder order(long id, long patientId, Long departmentId) {
        ImagingOrder o = new ImagingOrder();
        o.setId(id);
        o.setPatientId(patientId);
        o.setOrderingDepartmentId(departmentId);
        o.setOrderCode("CD" + id);
        return o;
    }

    private static Patient patient(long id) {
        Patient p = new Patient();
        p.setId(id);
        p.setPatientCode("BN" + id);
        p.setFullName("Benh Nhan Gia " + id);
        return p;
    }

    /* ---------------------------------------------------------------- search */

    @Test
    void worklist_tab_va_status_giao_rong_tra_trang_rong_khong_goi_dao() {
        StudyPageResponse r = service.search(filter("PENDING", List.of("READ"), null, null), null, null, null);

        assertThat(r.total()).isZero();
        assertThat(r.items()).isEmpty();
        verify(studyDao, never()).search(any());
    }

    @Test
    void worklist_tab_done_khong_status_loc_moi_trang_thai_tru_scheduled() {
        when(studyDao.search(any())).thenReturn(new StudyDao.SearchResult(List.of(), 0));
        ArgumentCaptor<StudyDao.SearchCriteria> captor = ArgumentCaptor.forClass(StudyDao.SearchCriteria.class);

        service.search(filter("DONE", null, " ", List.of()), 0, 0, null);

        verify(studyDao).search(captor.capture());
        assertThat(captor.getValue().statuses()).doesNotContain(StudyStatus.SCHEDULED).hasSize(6);
        assertThat(captor.getValue().filter().timeField()).isEqualTo(WorklistTimeField.SCHEDULED);
        assertThat(captor.getValue().filter().departmentIds()).isEmpty();
        assertThat(captor.getValue().page()).isEqualTo(1);
    }

    @Test
    void worklist_status_khong_tab_bo_gia_tri_rong_va_giu_status() {
        when(studyDao.search(any())).thenReturn(new StudyDao.SearchResult(List.of(), 0));
        ArgumentCaptor<StudyDao.SearchCriteria> captor = ArgumentCaptor.forClass(StudyDao.SearchCriteria.class);

        service.search(filter(null, Arrays.asList("READ", null, " ", "APPROVED"), "COMPLETED", null),
                2, 50, "status,desc");

        verify(studyDao).search(captor.capture());
        assertThat(captor.getValue().statuses()).containsExactly(StudyStatus.READ, StudyStatus.APPROVED);
        assertThat(captor.getValue().filter().timeField()).isEqualTo(WorklistTimeField.COMPLETED);
        assertThat(captor.getValue().sortField()).isEqualTo("status");
        assertThat(captor.getValue().ascending()).isFalse();
    }

    @Test
    void worklist_tab_all_va_status_rong_khong_loc_trang_thai() {
        when(studyDao.search(any())).thenReturn(new StudyDao.SearchResult(List.of(), 0));
        ArgumentCaptor<StudyDao.SearchCriteria> captor = ArgumentCaptor.forClass(StudyDao.SearchCriteria.class);

        service.search(filter(null, List.of(), null, null), null, null, null);

        verify(studyDao).search(captor.capture());
        assertThat(captor.getValue().statuses()).isNull();
    }

    @Test
    void worklist_ghep_quan_he_va_chiu_duoc_chi_dinh_hoac_khoa_thieu() {
        Study full = study(1L, 10L, StudyStatus.READ);
        full.setDeviceId(5L);
        full.setPerformedByUserId(7L);
        full.setReadingUserId(8L);
        full.setApprovingUserId(9L);
        Study orphan = study(2L, 20L, StudyStatus.SCHEDULED);
        Study noDept = study(3L, 30L, StudyStatus.SCHEDULED);
        when(studyDao.search(any())).thenReturn(new StudyDao.SearchResult(List.of(full, orphan, noDept), 3));
        when(imagingOrderDao.findById(10L)).thenReturn(Optional.of(order(10L, 100L, 4L)));
        when(imagingOrderDao.findById(20L)).thenReturn(Optional.empty());
        when(imagingOrderDao.findById(30L)).thenReturn(Optional.of(order(30L, 300L, null)));
        when(patientDao.findById(100L)).thenReturn(Optional.of(patient(100L)));
        when(patientDao.findById(300L)).thenReturn(Optional.empty());
        Department dept = new Department();
        dept.setId(4L);
        dept.setName("Khoa Noi");
        when(departmentDao.findAll()).thenReturn(List.of(dept));
        Device device = new Device();
        device.setId(5L);
        device.setName("CT 1");
        when(deviceDao.findAll()).thenReturn(List.of(device));
        ServiceItem item = new ServiceItem();
        item.setId(1L);
        item.setName("CT so nao");
        when(serviceItemDao.findAll()).thenReturn(List.of(item));
        AppUser u7 = new AppUser();
        u7.setId(7L);
        u7.setUsername("ktv");
        AppUser u8 = new AppUser();
        u8.setId(8L);
        u8.setUsername("bscdha");
        when(appUserDao.findAll()).thenReturn(List.of(u7, u8));

        StudyPageResponse r = service.search(filter(null, null, null, null), 1, 20, null);

        assertThat(r.total()).isEqualTo(3);
        StudyResponse first = r.items().get(0);
        assertThat(first.patient().patientCode()).isEqualTo("BN100");
        assertThat(first.department().name()).isEqualTo("Khoa Noi");
        assertThat(first.device().name()).isEqualTo("CT 1");
        assertThat(first.serviceItem().name()).isEqualTo("CT so nao");
        assertThat(first.performedBy().username()).isEqualTo("ktv");
        assertThat(first.readingUser().username()).isEqualTo("bscdha");
        assertThat(first.approvingUser()).isNull();
        StudyResponse second = r.items().get(1);
        assertThat(second.order()).isNull();
        assertThat(second.patient()).isNull();
        assertThat(second.department()).isNull();
        assertThat(second.device()).isNull();
        assertThat(second.performedBy()).isNull();
        StudyResponse third = r.items().get(2);
        assertThat(third.order()).isNotNull();
        assertThat(third.patient()).isNull();
        assertThat(third.department()).isNull();
    }

    @Test
    void worklist_loc_khoa_mo_rong_ca_khoa_con() {
        Department parent = new Department();
        parent.setId(1L);
        Department child = new Department();
        child.setId(2L);
        child.setParentId(1L);
        when(departmentDao.findAll()).thenReturn(List.of(parent, child));
        when(studyDao.search(any())).thenReturn(new StudyDao.SearchResult(List.of(), 0));
        ArgumentCaptor<StudyDao.SearchCriteria> captor = ArgumentCaptor.forClass(StudyDao.SearchCriteria.class);

        service.search(new WorklistFilterRequest(null, null, List.of(1L), null, List.of("CR", "", "DX"), "INPATIENT", null,
                LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 8), " BN1 ", "", null, null), null, null, null);

        verify(studyDao).search(captor.capture());
        StudyDao.FilterCriteria f = captor.getValue().filter();
        assertThat(f.departmentIds()).containsExactlyInAnyOrder(1L, 2L);
        assertThat(f.modalities()).containsExactly(Modality.CR, Modality.DX);
        assertThat(f.patientCode()).isEqualTo("BN1");
        assertThat(f.fullName()).isNull();
        assertThat(f.dateFrom()).isEqualTo(LocalDateTime.of(2026, 12, 1, 0, 0));
        assertThat(f.dateTo()).isEqualTo(LocalDateTime.of(2026, 12, 8, 23, 59, 59));
    }

    @Test
    void worklist_time_field_sai_tra_400() {
        assertApi(() -> service.search(filter(null, null, "BOGUS", null), null, null, null),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
    }

    /* ------------------------------------------------------------ getDetail */

    @Test
    void chi_tiet_benh_nhan_khong_ton_tai_tra_404() {
        when(studyDao.findById(1L)).thenReturn(Optional.of(study(1L, 10L, StudyStatus.SCHEDULED)));
        when(imagingOrderDao.findById(10L)).thenReturn(Optional.of(order(10L, 100L, null)));
        when(patientDao.findById(100L)).thenReturn(Optional.empty());

        assertApi(() -> service.getDetailById(1L), HttpStatus.NOT_FOUND, "PATIENT_NOT_FOUND");
    }

    @Test
    void chi_tiet_dich_vu_khong_ton_tai_tra_404() {
        when(studyDao.findById(1L)).thenReturn(Optional.of(study(1L, 10L, StudyStatus.SCHEDULED)));
        when(imagingOrderDao.findById(10L)).thenReturn(Optional.of(order(10L, 100L, null)));
        when(patientDao.findById(100L)).thenReturn(Optional.of(patient(100L)));
        when(serviceItemDao.findById(1L)).thenReturn(Optional.empty());

        assertApi(() -> service.getDetailById(1L), HttpStatus.NOT_FOUND, "SERVICE_ITEM_NOT_FOUND");
    }

    @Test
    void chi_tiet_co_khoa_va_nguoi_thuc_hien() {
        Study s = study(1L, 10L, StudyStatus.READ);
        s.setPerformedByUserId(7L);
        s.setReadingUserId(8L);
        when(studyDao.findById(1L)).thenReturn(Optional.of(s));
        when(studyDao.findByOrderId(10L)).thenReturn(List.of(s));
        when(imagingOrderDao.findById(10L)).thenReturn(Optional.of(order(10L, 100L, 4L)));
        when(patientDao.findById(100L)).thenReturn(Optional.of(patient(100L)));
        when(serviceItemDao.findById(1L)).thenReturn(Optional.of(new ServiceItem()));
        Department dept = new Department();
        dept.setId(4L);
        dept.setName("Khoa Ngoai");
        when(departmentDao.findById(4L)).thenReturn(Optional.of(dept));
        AppUser u = new AppUser();
        u.setId(7L);
        u.setUsername("ktv");
        u.setFullName("Ky Thuat Vien");
        when(appUserDao.findById(7L)).thenReturn(Optional.of(u));

        StudyDetailResponse r = service.getDetailById(1L);

        assertThat(r.department().name()).isEqualTo("Khoa Ngoai");
        assertThat(r.performedBy().fullName()).isEqualTo("Ky Thuat Vien");
        assertThat(r.readingUser()).isNull();
        assertThat(r.approvingUser()).isNull();
        assertThat(r.device()).isNull();
        assertThat(r.order().studies()).hasSize(1);
    }

    @Test
    void chi_tiet_khoa_chi_dinh_khong_con_ton_tai_tra_null() {
        when(studyDao.findById(1L)).thenReturn(Optional.of(study(1L, 10L, StudyStatus.READ)));
        when(imagingOrderDao.findById(10L)).thenReturn(Optional.of(order(10L, 100L, 4L)));
        when(patientDao.findById(100L)).thenReturn(Optional.of(patient(100L)));
        when(serviceItemDao.findById(1L)).thenReturn(Optional.of(new ServiceItem()));
        when(departmentDao.findById(4L)).thenReturn(Optional.empty());

        assertThat(service.getDetailById(1L).department()).isNull();
    }

    /* ----------------------------------------------------------- viewerLink */

    @Test
    void deep_link_uid_rong_tra_422() {
        Study s = study(1L, 10L, StudyStatus.UNREAD);
        s.setStudyInstanceUid("  ");
        when(studyDao.findById(1L)).thenReturn(Optional.of(s));

        assertApi(() -> service.getViewerLink(1L), HttpStatus.UNPROCESSABLE_ENTITY, "STUDY_NO_DICOM_IMAGE");
    }

    @Test
    void deep_link_bo_dau_gach_cuoi_base_url() {
        Study s = study(1L, 10L, StudyStatus.UNREAD);
        s.setStudyInstanceUid("1.2.3");
        when(studyDao.findById(1L)).thenReturn(Optional.of(s));
        when(imagingOrderDao.findById(10L)).thenReturn(Optional.of(order(10L, 100L, null)));
        ReflectionTestUtils.setField(service, "ohifBaseUrl", " http://ohif.local/ ");

        ViewerLinkResponse r = service.getViewerLink(1L);

        assertThat(r.viewerUrl()).isEqualTo("http://ohif.local/mo-ca?uid=1.2.3");
        assertThat(r.patientId()).isEqualTo(100L);
    }

    @Test
    void deep_link_base_url_rong_hoac_null_dung_mac_dinh() {
        Study s = study(1L, 10L, StudyStatus.UNREAD);
        s.setStudyInstanceUid("1.2.3");
        when(studyDao.findById(1L)).thenReturn(Optional.of(s));
        when(imagingOrderDao.findById(10L)).thenReturn(Optional.of(order(10L, 100L, null)));

        ReflectionTestUtils.setField(service, "ohifBaseUrl", " ");
        assertThat(service.getViewerLink(1L).viewerUrl()).isEqualTo("http://127.0.0.1:8899/mo-ca?uid=1.2.3");
        ReflectionTestUtils.setField(service, "ohifBaseUrl", null);
        assertThat(service.getViewerLink(1L).viewerUrl()).isEqualTo("http://127.0.0.1:8899/mo-ca?uid=1.2.3");
    }

    /* ----------------------------------------------------------- addToOrder */

    @Test
    void them_ca_bo_qua_so_accession_da_dung() {
        when(imagingOrderDao.findById(10L)).thenReturn(Optional.of(order(10L, 100L, null)));
        when(serviceItemDao.findById(1L)).thenReturn(Optional.of(new ServiceItem()));
        when(dailySequenceDao.next(anyString())).thenReturn(1, 2);
        when(studyDao.findByAccessionNumber(anyString()))
                .thenReturn(Optional.of(new Study()), Optional.empty());

        StudyResponse r = service.addToOrder(10L,
                new StudyCreateRequest(1L, null, LocalDateTime.of(2026, 12, 8, 9, 0)));

        assertThat(r.status()).isEqualTo(StudyStatus.SCHEDULED);
        assertThat(r.orderId()).isEqualTo(10L);
        assertThat(r.accessionNumber()).endsWith("0002");
    }

    @Test
    void them_ca_het_so_accession_trong_ngay_tra_409() {
        when(imagingOrderDao.findById(10L)).thenReturn(Optional.of(order(10L, 100L, null)));
        when(serviceItemDao.findById(1L)).thenReturn(Optional.of(new ServiceItem()));
        when(dailySequenceDao.next(anyString())).thenReturn(Integer.MAX_VALUE);

        assertApi(() -> service.addToOrder(10L, new StudyCreateRequest(1L, null, LocalDateTime.now())),
                HttpStatus.CONFLICT, "ACCESSION_SEQUENCE_EXHAUSTED");
    }

    @Test
    void them_ca_dich_vu_hoac_may_khong_ton_tai_tra_422() {
        when(imagingOrderDao.findById(10L)).thenReturn(Optional.of(order(10L, 100L, null)));
        when(serviceItemDao.findById(1L)).thenReturn(Optional.empty());
        when(serviceItemDao.findById(2L)).thenReturn(Optional.of(new ServiceItem()));
        when(deviceDao.findById(9L)).thenReturn(Optional.empty());

        assertApi(() -> service.addToOrder(10L, new StudyCreateRequest(1L, null, LocalDateTime.now())),
                HttpStatus.UNPROCESSABLE_ENTITY, "STUDY_SERVICE_ITEM_NOT_FOUND");
        assertApi(() -> service.addToOrder(10L, new StudyCreateRequest(2L, 9L, LocalDateTime.now())),
                HttpStatus.UNPROCESSABLE_ENTITY, "STUDY_DEVICE_NOT_FOUND");
    }

    /* --------------------------------------------------------------- update */

    @Test
    void sua_ca_dat_uid_khong_phai_ktv_tra_403() {
        loginAs("RADIOLOGIST");
        when(studyDao.findById(1L)).thenReturn(Optional.of(study(1L, 10L, StudyStatus.SCHEDULED)));

        assertApi(() -> service.update(1L, new StudyUpdateRequest(null, null, null, null, null, "1.2.3")),
                HttpStatus.FORBIDDEN, "FORBIDDEN");
    }

    @Test
    void sua_ca_da_duyet_tra_409() {
        loginAs("TECHNICIAN");
        when(studyDao.findById(1L)).thenReturn(Optional.of(study(1L, 10L, StudyStatus.APPROVED)));

        assertApi(() -> service.update(1L, new StudyUpdateRequest(null, null, null, null, null, null)),
                HttpStatus.CONFLICT, "STUDY_NOT_EDITABLE");
    }

    @Test
    void sua_ca_khong_co_trang_thai_tra_500() {
        loginAs("TECHNICIAN");
        when(studyDao.findById(1L)).thenReturn(Optional.of(study(1L, null, null)));

        assertApi(() -> service.update(1L, new StudyUpdateRequest(null, null, null, null, null, null)),
                HttpStatus.INTERNAL_SERVER_ERROR, "STUDY_STATUS_INVALID");
    }

    @Test
    void sua_ca_uid_trung_ca_khac_tra_409() {
        loginAs("TECHNICIAN");
        when(studyDao.findById(1L)).thenReturn(Optional.of(study(1L, 10L, StudyStatus.SCHEDULED)));
        when(studyLookupDao.existsOtherStudyWithInstanceUid("1.2.3", 1L)).thenReturn(true);

        assertApi(() -> service.update(1L, new StudyUpdateRequest(null, null, null, null, null, "1.2.3")),
                HttpStatus.CONFLICT, "STUDY_INSTANCE_UID_DUPLICATE");
    }

    @Test
    void sua_ca_giu_uid_cu_khong_kiem_trung_va_cap_nhat_moi_truong() {
        loginAs("TECHNICIAN");
        Study s = study(1L, 10L, StudyStatus.READING);
        s.setStudyInstanceUid("1.2.3");
        when(studyDao.findById(1L)).thenReturn(Optional.of(s));
        when(serviceItemDao.findById(2L)).thenReturn(Optional.of(new ServiceItem()));
        when(deviceDao.findById(3L)).thenReturn(Optional.of(new Device()));
        LocalDateTime t1 = LocalDateTime.of(2026, 12, 8, 8, 0);
        LocalDateTime t2 = LocalDateTime.of(2026, 12, 8, 8, 30);
        LocalDateTime t3 = LocalDateTime.of(2026, 12, 8, 9, 0);

        StudyResponse r = service.update(1L, new StudyUpdateRequest(2L, 3L, t1, t2, t3, "1.2.3"));

        verify(studyLookupDao, never()).existsOtherStudyWithInstanceUid(anyString(), anyLong());
        assertThat(r.serviceItemId()).isEqualTo(2L);
        assertThat(r.deviceId()).isEqualTo(3L);
        assertThat(r.scheduledAt()).isEqualTo(t1);
        assertThat(r.startedAt()).isEqualTo(t2);
        assertThat(r.completedAt()).isEqualTo(t3);
        assertThat(r.studyInstanceUid()).isEqualTo("1.2.3");
    }

    @Test
    void sua_ca_khong_truyen_truong_nao_giu_nguyen() {
        loginAs("TECHNICIAN");
        Study s = study(1L, 10L, StudyStatus.SCHEDULED);
        s.setDeviceId(5L);
        when(studyDao.findById(1L)).thenReturn(Optional.of(s));

        StudyResponse r = service.update(1L, new StudyUpdateRequest(null, null, null, null, null, null));

        assertThat(r.serviceItemId()).isEqualTo(1L);
        assertThat(r.deviceId()).isEqualTo(5L);
        assertThat(r.studyInstanceUid()).isNull();
    }
}
