package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.BedAssignmentDao;
import com.vrris.pacs.dao.BedDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.DeviceDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dao.RoomDao;
import com.vrris.pacs.dao.ServiceItemDao;
import com.vrris.pacs.dto.request.AdminBedCreateRequest;
import com.vrris.pacs.dto.request.AdminBedUpdateRequest;
import com.vrris.pacs.dto.request.AdminDepartmentCreateRequest;
import com.vrris.pacs.dto.request.AdminDepartmentUpdateRequest;
import com.vrris.pacs.dto.request.AdminDeviceCreateRequest;
import com.vrris.pacs.dto.request.AdminDeviceUpdateRequest;
import com.vrris.pacs.dto.request.AdminRoomCreateRequest;
import com.vrris.pacs.dto.request.AdminRoomUpdateRequest;
import com.vrris.pacs.dto.request.AdminServiceItemCreateRequest;
import com.vrris.pacs.dto.request.AdminServiceItemUpdateRequest;
import com.vrris.pacs.dto.response.AdminBedOverviewResponse;
import com.vrris.pacs.dto.response.AdminDepartmentResponse;
import com.vrris.pacs.dto.response.AdminDeviceResponse;
import com.vrris.pacs.dto.response.AdminRoomOverviewResponse;
import com.vrris.pacs.dto.response.AdminServiceItemResponse;
import com.vrris.pacs.enums.DepartmentType;
import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.Bed;
import com.vrris.pacs.model.BedAssignment;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Device;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Room;
import com.vrris.pacs.model.ServiceItem;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.http.HttpStatus;

import java.time.LocalDateTime;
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

/** Phủ các nhánh kiểm tra/cập nhật từng phần của AdminCatalogServiceImpl. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class AdminCatalogServiceImplBranchTest {

    @Mock
    private DepartmentDao departmentDao;

    @Mock
    private DeviceDao deviceDao;

    @Mock
    private ServiceItemDao serviceItemDao;

    @Mock
    private RoomDao roomDao;

    @Mock
    private BedDao bedDao;

    @Mock
    private BedAssignmentDao bedAssignmentDao;

    @Mock
    private PatientDao patientDao;

    private AdminCatalogServiceImpl service;

    @BeforeEach
    void setUp() {
        service = new AdminCatalogServiceImpl(
                departmentDao, deviceDao, serviceItemDao, roomDao, bedDao, bedAssignmentDao, patientDao);
        when(departmentDao.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(deviceDao.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(serviceItemDao.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(roomDao.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(bedDao.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(departmentDao.findById(anyLong())).thenReturn(Optional.empty());
        when(bedAssignmentDao.findAllOpen()).thenReturn(List.of());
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

    private static Department department(long id, DepartmentType type, Long parentId) {
        Department d = new Department();
        d.setId(id);
        d.setCode("K" + id);
        d.setName("Khoa " + id);
        d.setType(type);
        d.setParentId(parentId);
        d.setSortOrder(1);
        d.setIsActive(Boolean.TRUE);
        return d;
    }

    private static Bed bed(long id, long roomId, int bedNo, boolean active, boolean occupied) {
        Bed b = new Bed();
        b.setId(id);
        b.setRoomId(roomId);
        b.setBedNo(bedNo);
        b.setCode("103." + bedNo);
        b.setIsActive(active);
        b.setIsOccupied(occupied);
        return b;
    }

    private static Room room(long id, long departmentId) {
        Room r = new Room();
        r.setId(id);
        r.setCode("103");
        r.setFloorNo(1);
        r.setDepartmentId(departmentId);
        r.setIsActive(Boolean.TRUE);
        r.setIsFull(Boolean.FALSE);
        return r;
    }

    /* ----------------------------------------------------------- Departments */

    @Test
    void liet_ke_khoa_theo_cay_va_map_du_truong() {
        when(departmentDao.findAllOrderedByTree()).thenReturn(List.of(department(1L, DepartmentType.KHOA, null)));

        List<AdminDepartmentResponse> result = service.listDepartments();

        assertThat(result).singleElement().satisfies(r -> {
            assertThat(r.code()).isEqualTo("K1");
            assertThat(r.type()).isEqualTo(DepartmentType.KHOA);
            assertThat(r.isActive()).isTrue();
        });
    }

    @Test
    void tao_khoa_chuan_hoa_ma_va_ap_mac_dinh_sort_va_active() {
        when(departmentDao.findByCode("CDHA")).thenReturn(Optional.empty());

        AdminDepartmentResponse r = service.createDepartment(
                new AdminDepartmentCreateRequest(" cdha ", "  Chan doan hinh anh ", null, DepartmentType.KHOA, null, null));

        assertThat(r.code()).isEqualTo("CDHA");
        assertThat(r.name()).isEqualTo("Chan doan hinh anh");
        assertThat(r.sortOrder()).isZero();
        assertThat(r.isActive()).isTrue();
    }

    @Test
    void tao_nhom_co_khoa_cha_giu_sort_va_active_tu_request() {
        when(departmentDao.findByCode("NHOM1")).thenReturn(Optional.empty());
        when(departmentDao.findById(5L)).thenReturn(Optional.of(department(5L, DepartmentType.KHOA, null)));

        AdminDepartmentResponse r = service.createDepartment(
                new AdminDepartmentCreateRequest("nhom1", "Nhom 1", 5L, DepartmentType.NHOM, 7, Boolean.FALSE));

        assertThat(r.parentId()).isEqualTo(5L);
        assertThat(r.sortOrder()).isEqualTo(7);
        assertThat(r.isActive()).isFalse();
    }

    @Test
    void tao_khoa_trung_ma_tra_409() {
        when(departmentDao.findByCode("K1")).thenReturn(Optional.of(department(1L, DepartmentType.KHOA, null)));

        assertApi(() -> service.createDepartment(
                        new AdminDepartmentCreateRequest("k1", "X", null, DepartmentType.KHOA, null, null)),
                HttpStatus.CONFLICT, "DEPARTMENT_DUPLICATE_CODE");
        verify(departmentDao, never()).save(any());
    }

    @Test
    void tao_nhom_khong_co_khoa_cha_tra_422() {
        when(departmentDao.findByCode(anyString())).thenReturn(Optional.empty());

        assertApi(() -> service.createDepartment(
                        new AdminDepartmentCreateRequest("n2", "Nhom", null, DepartmentType.NHOM, null, null)),
                HttpStatus.UNPROCESSABLE_ENTITY, "DEPARTMENT_PARENT_REQUIRED");
    }

    @Test
    void tao_khoa_voi_khoa_cha_khong_ton_tai_tra_422() {
        when(departmentDao.findByCode(anyString())).thenReturn(Optional.empty());

        assertApi(() -> service.createDepartment(
                        new AdminDepartmentCreateRequest("n3", "Nhom", 99L, DepartmentType.NHOM, null, null)),
                HttpStatus.UNPROCESSABLE_ENTITY, "DEPARTMENT_PARENT_NOT_FOUND");
    }

    @Test
    void sua_khoa_khong_ton_tai_tra_404() {
        assertApi(() -> service.updateDepartment(1L,
                        new AdminDepartmentUpdateRequest("A", null, null, null, null, null)),
                HttpStatus.NOT_FOUND, "DEPARTMENT_NOT_FOUND");
    }

    @Test
    void sua_khoa_chon_chinh_minh_lam_cha_tra_422() {
        when(departmentDao.findById(3L)).thenReturn(Optional.of(department(3L, DepartmentType.KHOA, null)));

        assertApi(() -> service.updateDepartment(3L,
                        new AdminDepartmentUpdateRequest(null, 3L, null, null, null, null)),
                HttpStatus.UNPROCESSABLE_ENTITY, "DEPARTMENT_INVALID_PARENT");
    }

    @Test
    void sua_khoa_ten_rong_tra_400() {
        when(departmentDao.findById(3L)).thenReturn(Optional.of(department(3L, DepartmentType.KHOA, null)));

        assertApi(() -> service.updateDepartment(3L,
                        new AdminDepartmentUpdateRequest("   ", null, null, null, null, null)),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
    }

    @Test
    void sua_khoa_xoa_cha_va_doi_loai_thanh_khoa() {
        Department nhom = department(4L, DepartmentType.NHOM, 1L);
        when(departmentDao.findById(4L)).thenReturn(Optional.of(nhom));

        AdminDepartmentResponse r = service.updateDepartment(4L,
                new AdminDepartmentUpdateRequest(" Khoa moi ", 2L, Boolean.TRUE, DepartmentType.KHOA, 9, Boolean.FALSE));

        assertThat(r.parentId()).isNull();
        assertThat(r.type()).isEqualTo(DepartmentType.KHOA);
        assertThat(r.name()).isEqualTo("Khoa moi");
        assertThat(r.sortOrder()).isEqualTo(9);
        assertThat(r.isActive()).isFalse();
    }

    @Test
    void sua_khoa_xoa_cha_cua_nhom_tra_422() {
        when(departmentDao.findById(4L)).thenReturn(Optional.of(department(4L, DepartmentType.NHOM, 1L)));

        assertApi(() -> service.updateDepartment(4L,
                        new AdminDepartmentUpdateRequest(null, null, Boolean.TRUE, null, null, null)),
                HttpStatus.UNPROCESSABLE_ENTITY, "DEPARTMENT_PARENT_REQUIRED");
    }

    @Test
    void sua_khoa_doi_cha_moi_giu_nguyen_truong_null() {
        Department nhom = department(4L, DepartmentType.NHOM, 1L);
        when(departmentDao.findById(4L)).thenReturn(Optional.of(nhom));
        when(departmentDao.findById(2L)).thenReturn(Optional.of(department(2L, DepartmentType.KHOA, null)));

        AdminDepartmentResponse r = service.updateDepartment(4L,
                new AdminDepartmentUpdateRequest(null, 2L, Boolean.FALSE, null, null, null));

        assertThat(r.parentId()).isEqualTo(2L);
        assertThat(r.type()).isEqualTo(DepartmentType.NHOM);
        assertThat(r.name()).isEqualTo("Khoa 4");
        assertThat(r.sortOrder()).isEqualTo(1);
        assertThat(r.isActive()).isTrue();
    }

    @Test
    void sua_khoa_giu_cha_cu_khi_khong_truyen_parent() {
        when(departmentDao.findById(4L)).thenReturn(Optional.of(department(4L, DepartmentType.NHOM, 1L)));
        when(departmentDao.findById(1L)).thenReturn(Optional.of(department(1L, DepartmentType.KHOA, null)));

        AdminDepartmentResponse r = service.updateDepartment(4L,
                new AdminDepartmentUpdateRequest(null, null, null, null, null, null));

        assertThat(r.parentId()).isEqualTo(1L);
    }

    /* --------------------------------------------------------------- Devices */

    @Test
    void liet_ke_may_chup() {
        Device d = new Device();
        d.setId(1L);
        d.setCode("CT01");
        d.setModality(Modality.CT);
        when(deviceDao.findAllOrdered()).thenReturn(List.of(d));

        assertThat(service.listDevices()).singleElement()
                .satisfies(r -> assertThat(r.modality()).isEqualTo(Modality.CT));
    }

    @Test
    void tao_may_chup_chuan_hoa_ma_va_bo_chuoi_rong() {
        when(deviceDao.findByCode("CT09")).thenReturn(Optional.empty());
        when(departmentDao.findById(1L)).thenReturn(Optional.of(department(1L, DepartmentType.KHOA, null)));

        AdminDeviceResponse r = service.createDevice(
                new AdminDeviceCreateRequest("ct09", " May CT ", Modality.CT, 1L, "  ", null, null));

        assertThat(r.code()).isEqualTo("CT09");
        assertThat(r.name()).isEqualTo("May CT");
        assertThat(r.aeTitle()).isNull();
        assertThat(r.stationName()).isNull();
        assertThat(r.isActive()).isTrue();
    }

    @Test
    void tao_may_chup_giu_active_false() {
        when(deviceDao.findByCode("MR1")).thenReturn(Optional.empty());
        when(departmentDao.findById(1L)).thenReturn(Optional.of(department(1L, DepartmentType.KHOA, null)));

        AdminDeviceResponse r = service.createDevice(
                new AdminDeviceCreateRequest("mr1", "MR", Modality.MR, 1L, "AE_MR", "ST1", Boolean.FALSE));

        assertThat(r.aeTitle()).isEqualTo("AE_MR");
        assertThat(r.isActive()).isFalse();
    }

    @Test
    void tao_may_chup_trung_ma_tra_409() {
        when(deviceDao.findByCode("CT01")).thenReturn(Optional.of(new Device()));

        assertApi(() -> service.createDevice(
                        new AdminDeviceCreateRequest("ct01", "X", Modality.CT, 1L, null, null, null)),
                HttpStatus.CONFLICT, "DEVICE_DUPLICATE_CODE");
    }

    @Test
    void tao_may_chup_khoa_khong_ton_tai_tra_422() {
        when(deviceDao.findByCode(anyString())).thenReturn(Optional.empty());

        assertApi(() -> service.createDevice(
                        new AdminDeviceCreateRequest("ct02", "X", Modality.CT, 77L, null, null, null)),
                HttpStatus.UNPROCESSABLE_ENTITY, "DEVICE_DEPARTMENT_NOT_FOUND");
    }

    @Test
    void sua_may_chup_khong_ton_tai_tra_404() {
        when(deviceDao.findById(1L)).thenReturn(Optional.empty());

        assertApi(() -> service.updateDevice(1L, new AdminDeviceUpdateRequest(null, null, null, null, null, null)),
                HttpStatus.NOT_FOUND, "DEVICE_NOT_FOUND");
    }

    @Test
    void sua_may_chup_ten_rong_tra_400() {
        when(deviceDao.findById(1L)).thenReturn(Optional.of(new Device()));

        assertApi(() -> service.updateDevice(1L, new AdminDeviceUpdateRequest(" ", null, null, null, null, null)),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
    }

    @Test
    void sua_may_chup_doi_khoa_khong_ton_tai_tra_422() {
        when(deviceDao.findById(1L)).thenReturn(Optional.of(new Device()));

        assertApi(() -> service.updateDevice(1L, new AdminDeviceUpdateRequest(null, null, 8L, null, null, null)),
                HttpStatus.UNPROCESSABLE_ENTITY, "DEVICE_DEPARTMENT_NOT_FOUND");
    }

    @Test
    void sua_may_chup_cap_nhat_moi_truong() {
        Device d = new Device();
        d.setId(1L);
        d.setName("Cu");
        d.setModality(Modality.CT);
        d.setDepartmentId(1L);
        d.setAeTitle("AE_OLD");
        d.setStationName("ST_OLD");
        d.setIsActive(Boolean.TRUE);
        when(deviceDao.findById(1L)).thenReturn(Optional.of(d));
        when(departmentDao.findById(2L)).thenReturn(Optional.of(department(2L, DepartmentType.KHOA, null)));

        AdminDeviceResponse r = service.updateDevice(1L,
                new AdminDeviceUpdateRequest(" Moi ", Modality.MR, 2L, "", "ST_NEW", Boolean.FALSE));

        assertThat(r.name()).isEqualTo("Moi");
        assertThat(r.modality()).isEqualTo(Modality.MR);
        assertThat(r.departmentId()).isEqualTo(2L);
        assertThat(r.aeTitle()).isNull();
        assertThat(r.stationName()).isEqualTo("ST_NEW");
        assertThat(r.isActive()).isFalse();
    }

    @Test
    void sua_may_chup_khong_truyen_gi_giu_nguyen() {
        Device d = new Device();
        d.setId(1L);
        d.setName("Cu");
        d.setModality(Modality.CT);
        d.setAeTitle("AE_OLD");
        d.setIsActive(Boolean.TRUE);
        when(deviceDao.findById(1L)).thenReturn(Optional.of(d));

        AdminDeviceResponse r = service.updateDevice(1L, new AdminDeviceUpdateRequest(null, null, null, null, null, null));

        assertThat(r.name()).isEqualTo("Cu");
        assertThat(r.modality()).isEqualTo(Modality.CT);
        assertThat(r.aeTitle()).isEqualTo("AE_OLD");
        assertThat(r.isActive()).isTrue();
    }

    /* --------------------------------------------------------- Service Items */

    @Test
    void liet_ke_dich_vu() {
        ServiceItem s = new ServiceItem();
        s.setCode("CT_SO_NAO");
        when(serviceItemDao.findAllOrdered()).thenReturn(List.of(s));

        assertThat(service.listServiceItems()).extracting(AdminServiceItemResponse::code).containsExactly("CT_SO_NAO");
    }

    @Test
    void tao_dich_vu_chuan_hoa_ma_va_mac_dinh_active() {
        when(serviceItemDao.findByCode("CT_NGUC")).thenReturn(Optional.empty());

        AdminServiceItemResponse r = service.createServiceItem(
                new AdminServiceItemCreateRequest("ct_nguc", " CT nguc ", Modality.CT, " ", null));

        assertThat(r.code()).isEqualTo("CT_NGUC");
        assertThat(r.name()).isEqualTo("CT nguc");
        assertThat(r.bodyPart()).isNull();
        assertThat(r.isActive()).isTrue();
    }

    @Test
    void tao_dich_vu_giu_active_false() {
        when(serviceItemDao.findByCode("X1")).thenReturn(Optional.empty());

        AdminServiceItemResponse r = service.createServiceItem(
                new AdminServiceItemCreateRequest("x1", "X", Modality.DX, "CHEST", Boolean.FALSE));

        assertThat(r.bodyPart()).isEqualTo("CHEST");
        assertThat(r.isActive()).isFalse();
    }

    @Test
    void tao_dich_vu_trung_ma_tra_409() {
        when(serviceItemDao.findByCode("X1")).thenReturn(Optional.of(new ServiceItem()));

        assertApi(() -> service.createServiceItem(
                        new AdminServiceItemCreateRequest("x1", "X", Modality.DX, null, null)),
                HttpStatus.CONFLICT, "SERVICE_ITEM_DUPLICATE_CODE");
    }

    @Test
    void sua_dich_vu_khong_ton_tai_tra_404() {
        when(serviceItemDao.findById(1L)).thenReturn(Optional.empty());

        assertApi(() -> service.updateServiceItem(1L, new AdminServiceItemUpdateRequest(null, null, null, null)),
                HttpStatus.NOT_FOUND, "SERVICE_ITEM_NOT_FOUND");
    }

    @Test
    void sua_dich_vu_ten_rong_tra_400() {
        when(serviceItemDao.findById(1L)).thenReturn(Optional.of(new ServiceItem()));

        assertApi(() -> service.updateServiceItem(1L, new AdminServiceItemUpdateRequest("", null, null, null)),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
    }

    @Test
    void sua_dich_vu_cap_nhat_va_giu_nguyen_theo_truong() {
        ServiceItem s = new ServiceItem();
        s.setId(1L);
        s.setName("Cu");
        s.setModality(Modality.CT);
        s.setBodyPart("HEAD");
        s.setIsActive(Boolean.TRUE);
        when(serviceItemDao.findById(1L)).thenReturn(Optional.of(s));

        AdminServiceItemResponse r = service.updateServiceItem(1L,
                new AdminServiceItemUpdateRequest(" Moi ", Modality.MR, "", Boolean.FALSE));
        assertThat(r.name()).isEqualTo("Moi");
        assertThat(r.modality()).isEqualTo(Modality.MR);
        assertThat(r.bodyPart()).isNull();
        assertThat(r.isActive()).isFalse();

        AdminServiceItemResponse r2 = service.updateServiceItem(1L,
                new AdminServiceItemUpdateRequest(null, null, null, null));
        assertThat(r2.name()).isEqualTo("Moi");
        assertThat(r2.modality()).isEqualTo(Modality.MR);
        assertThat(r2.isActive()).isFalse();
    }

    /* ---------------------------------------------------------- Rooms & Beds */

    @Test
    void tong_quan_buong_loc_theo_khoa_va_gan_benh_nhan_dang_nam() {
        Room r1 = room(1L, 10L);
        Room r2 = room(2L, 20L);
        r2.setCode("104");
        when(roomDao.findAllOrdered()).thenReturn(List.of(r1, r2));
        Bed occupied = bed(11L, 1L, 1, true, true);
        Bed free = bed(12L, 1L, 2, true, false);
        Bed occupiedUnknownPatient = bed(13L, 1L, 3, true, true);
        when(bedDao.findAllOrdered()).thenReturn(List.of(occupied, free, occupiedUnknownPatient, bed(21L, 2L, 1, true, false)));
        BedAssignment a1 = new BedAssignment();
        a1.setId(100L);
        a1.setBedId(11L);
        a1.setPatientId(500L);
        a1.setVisitCode("VV1");
        a1.setAssignedAt(LocalDateTime.of(2026, 12, 1, 8, 0));
        BedAssignment a2 = new BedAssignment();
        a2.setId(101L);
        a2.setBedId(13L);
        a2.setPatientId(501L);
        when(bedAssignmentDao.findAllOpen()).thenReturn(List.of(a1, a2));
        Patient p = new Patient();
        p.setId(500L);
        p.setPatientCode("BN0001");
        p.setFullName("Nguyen Van Gia");
        when(patientDao.findById(500L)).thenReturn(Optional.of(p));
        when(patientDao.findById(501L)).thenReturn(Optional.empty());

        List<AdminRoomOverviewResponse> result = service.listRoomsOverview(10L);

        assertThat(result).singleElement().satisfies(r -> {
            assertThat(r.id()).isEqualTo(1L);
            assertThat(r.beds()).hasSize(3);
            assertThat(r.beds().get(0).occupant().patientCode()).isEqualTo("BN0001");
            assertThat(r.beds().get(0).occupant().visitCode()).isEqualTo("VV1");
            assertThat(r.beds().get(1).occupant()).isNull();
            assertThat(r.beds().get(2).occupant().patientCode()).isEqualTo("BN#501");
            assertThat(r.beds().get(2).occupant().patientName()).isEqualTo("Không rõ");
        });
    }

    @Test
    void tong_quan_buong_khong_loc_khoa_tra_ca_buong_khong_giuong() {
        when(roomDao.findAllOrdered()).thenReturn(List.of(room(1L, 10L), room(2L, 20L)));
        when(bedDao.findAllOrdered()).thenReturn(List.of(bed(11L, 1L, 1, true, false)));

        List<AdminRoomOverviewResponse> result = service.listRoomsOverview(null);

        assertThat(result).hasSize(2);
        assertThat(result.get(1).beds()).isEmpty();
    }

    @Test
    void tao_buong_trung_ma_tra_409() {
        when(roomDao.findByCode("103")).thenReturn(Optional.of(room(1L, 1L)));

        assertApi(() -> service.createRoom(new AdminRoomCreateRequest("103", 1L, null, null)),
                HttpStatus.CONFLICT, "ROOM_DUPLICATE_CODE");
    }

    @Test
    void tao_buong_khoa_khong_ton_tai_tra_422() {
        when(roomDao.findByCode("103")).thenReturn(Optional.empty());

        assertApi(() -> service.createRoom(new AdminRoomCreateRequest("103", 9L, null, null)),
                HttpStatus.UNPROCESSABLE_ENTITY, "ROOM_DEPARTMENT_NOT_FOUND");
    }

    @Test
    void tao_buong_so_giuong_khoi_tao_ngoai_khoang_tra_400() {
        when(roomDao.findByCode(anyString())).thenReturn(Optional.empty());
        when(departmentDao.findById(1L)).thenReturn(Optional.of(department(1L, DepartmentType.KHOA, null)));

        assertApi(() -> service.createRoom(new AdminRoomCreateRequest("103", 1L, -1, null)),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
        assertApi(() -> service.createRoom(new AdminRoomCreateRequest("103", 1L, 21, null)),
                HttpStatus.BAD_REQUEST, "VALIDATION_ERROR");
        verify(roomDao, never()).save(any());
    }

    @Test
    void tao_buong_khong_giuong_giu_active_false() {
        when(roomDao.findByCode(anyString())).thenReturn(Optional.empty());
        when(departmentDao.findById(1L)).thenReturn(Optional.of(department(1L, DepartmentType.KHOA, null)));

        AdminRoomOverviewResponse r = service.createRoom(new AdminRoomCreateRequest(" 1103 ", 1L, null, Boolean.FALSE));

        assertThat(r.code()).isEqualTo("1103");
        assertThat(r.floorNo()).isEqualTo(11);
        assertThat(r.isActive()).isFalse();
        assertThat(r.isFull()).isFalse();
        assertThat(r.beds()).isEmpty();
    }

    @Test
    void sua_buong_khong_ton_tai_tra_404() {
        when(roomDao.findByIdForUpdate(1L)).thenReturn(Optional.empty());

        assertApi(() -> service.updateRoom(1L, new AdminRoomUpdateRequest(null, null)),
                HttpStatus.NOT_FOUND, "ROOM_NOT_FOUND");
    }

    @Test
    void ngung_buong_dang_co_benh_nhan_tra_409() {
        when(roomDao.findByIdForUpdate(1L)).thenReturn(Optional.of(room(1L, 1L)));
        when(bedDao.findByRoomIdForUpdate(1L)).thenReturn(List.of(bed(11L, 1L, 1, true, false), bed(12L, 1L, 2, true, true)));

        assertApi(() -> service.updateRoom(1L, new AdminRoomUpdateRequest(null, Boolean.FALSE)),
                HttpStatus.CONFLICT, "ROOM_HAS_OCCUPIED_BEDS");
    }

    @Test
    void ngung_buong_trong_va_doi_khoa() {
        when(roomDao.findByIdForUpdate(1L)).thenReturn(Optional.of(room(1L, 1L)));
        when(bedDao.findByRoomIdForUpdate(1L)).thenReturn(List.of(bed(11L, 1L, 1, true, false)));
        when(departmentDao.findById(2L)).thenReturn(Optional.of(department(2L, DepartmentType.KHOA, null)));

        AdminRoomOverviewResponse r = service.updateRoom(1L, new AdminRoomUpdateRequest(2L, Boolean.FALSE));

        assertThat(r.departmentId()).isEqualTo(2L);
        assertThat(r.isActive()).isFalse();
        assertThat(r.beds()).hasSize(1);
    }

    @Test
    void sua_buong_doi_khoa_khong_ton_tai_tra_422() {
        when(roomDao.findByIdForUpdate(1L)).thenReturn(Optional.of(room(1L, 1L)));
        when(bedDao.findByRoomIdForUpdate(1L)).thenReturn(List.of());

        assertApi(() -> service.updateRoom(1L, new AdminRoomUpdateRequest(9L, Boolean.TRUE)),
                HttpStatus.UNPROCESSABLE_ENTITY, "ROOM_DEPARTMENT_NOT_FOUND");
    }

    @Test
    void sua_buong_khong_truyen_gi_giu_nguyen() {
        when(roomDao.findByIdForUpdate(1L)).thenReturn(Optional.of(room(1L, 1L)));
        when(bedDao.findByRoomIdForUpdate(1L)).thenReturn(List.of());

        AdminRoomOverviewResponse r = service.updateRoom(1L, new AdminRoomUpdateRequest(null, null));

        assertThat(r.departmentId()).isEqualTo(1L);
        assertThat(r.isActive()).isTrue();
    }

    @Test
    void them_giuong_buong_khong_ton_tai_tra_404() {
        when(roomDao.findByIdForUpdate(1L)).thenReturn(Optional.empty());

        assertApi(() -> service.createBed(1L, new AdminBedCreateRequest(1, null)),
                HttpStatus.NOT_FOUND, "ROOM_NOT_FOUND");
    }

    @Test
    void them_giuong_so_nho_hon_1_tra_422() {
        when(roomDao.findByIdForUpdate(1L)).thenReturn(Optional.of(room(1L, 1L)));

        assertApi(() -> service.createBed(1L, new AdminBedCreateRequest(0, null)),
                HttpStatus.UNPROCESSABLE_ENTITY, "BED_CODE_INVALID");
    }

    @Test
    void them_giuong_trung_ma_tra_409() {
        when(roomDao.findByIdForUpdate(1L)).thenReturn(Optional.of(room(1L, 1L)));
        when(bedDao.findByCode("103.2")).thenReturn(Optional.of(bed(12L, 1L, 2, true, false)));

        assertApi(() -> service.createBed(1L, new AdminBedCreateRequest(2, null)),
                HttpStatus.CONFLICT, "BED_DUPLICATE_CODE");
    }

    @Test
    void them_giuong_moi_tinh_lai_co_day_buong() {
        Room room = room(1L, 1L);
        room.setIsFull(Boolean.TRUE);
        when(roomDao.findByIdForUpdate(1L)).thenReturn(Optional.of(room));
        when(bedDao.findByCode("103.3")).thenReturn(Optional.empty());
        when(bedDao.findByRoomIdForUpdate(1L)).thenReturn(List.of(
                bed(11L, 1L, 1, true, true), bed(12L, 1L, 2, false, false), bed(13L, 1L, 3, true, false)));

        AdminBedOverviewResponse r = service.createBed(1L, new AdminBedCreateRequest(3, null));

        assertThat(r.code()).isEqualTo("103.3");
        assertThat(r.isActive()).isTrue();
        assertThat(r.isOccupied()).isFalse();
        assertThat(r.occupant()).isNull();
        assertThat(room.getIsFull()).isFalse();
    }

    @Test
    void them_giuong_ngung_dung_giu_active_false() {
        Room room = room(1L, 1L);
        when(roomDao.findByIdForUpdate(1L)).thenReturn(Optional.of(room));
        when(bedDao.findByCode("103.4")).thenReturn(Optional.empty());
        when(bedDao.findByRoomIdForUpdate(1L)).thenReturn(List.of(bed(11L, 1L, 1, true, true)));

        AdminBedOverviewResponse r = service.createBed(1L, new AdminBedCreateRequest(4, Boolean.FALSE));

        assertThat(r.isActive()).isFalse();
        assertThat(room.getIsFull()).isTrue();
    }

    @Test
    void sua_giuong_khong_ton_tai_tra_404() {
        when(bedDao.findRoomIdByBedId(1L)).thenReturn(Optional.empty());

        assertApi(() -> service.updateBed(1L, new AdminBedUpdateRequest(Boolean.TRUE)),
                HttpStatus.NOT_FOUND, "BED_NOT_FOUND");
    }

    @Test
    void sua_giuong_buong_khong_ton_tai_tra_404() {
        when(bedDao.findRoomIdByBedId(11L)).thenReturn(Optional.of(1L));
        when(bedDao.findByIdForUpdate(11L)).thenReturn(Optional.of(bed(11L, 1L, 1, false, false)));
        when(roomDao.findByIdForUpdate(1L)).thenReturn(Optional.empty());

        assertApi(() -> service.updateBed(11L, new AdminBedUpdateRequest(Boolean.TRUE)),
                HttpStatus.NOT_FOUND, "ROOM_NOT_FOUND");
    }

    @Test
    void kich_hoat_giuong_dang_co_benh_nhan_tra_kem_thong_tin_nguoi_nam() {
        Bed occupied = bed(11L, 1L, 1, true, true);
        when(bedDao.findRoomIdByBedId(11L)).thenReturn(Optional.of(1L));
        when(bedDao.findByIdForUpdate(11L)).thenReturn(Optional.of(occupied));
        when(roomDao.findByIdForUpdate(1L)).thenReturn(Optional.of(room(1L, 1L)));
        when(bedDao.findByRoomIdForUpdate(1L)).thenReturn(List.of(occupied));
        BedAssignment a = new BedAssignment();
        a.setId(100L);
        a.setBedId(11L);
        a.setPatientId(500L);
        when(bedAssignmentDao.findAllOpen()).thenReturn(List.of(a));
        Patient p = new Patient();
        p.setPatientCode("BN0002");
        p.setFullName("Tran Thi Mau");
        when(patientDao.findById(500L)).thenReturn(Optional.of(p));

        AdminBedOverviewResponse r = service.updateBed(11L, new AdminBedUpdateRequest(Boolean.TRUE));

        assertThat(r.isActive()).isTrue();
        assertThat(r.occupant()).isNotNull();
        assertThat(r.occupant().patientName()).isEqualTo("Tran Thi Mau");
    }

    @Test
    void ngung_giuong_trong_khong_co_nguoi_nam() {
        Bed free = bed(12L, 1L, 2, true, false);
        when(bedDao.findRoomIdByBedId(12L)).thenReturn(Optional.of(1L));
        when(bedDao.findByIdForUpdate(12L)).thenReturn(Optional.of(free));
        when(roomDao.findByIdForUpdate(1L)).thenReturn(Optional.of(room(1L, 1L)));
        when(bedDao.findByRoomIdForUpdate(1L)).thenReturn(List.of(free));

        AdminBedOverviewResponse r = service.updateBed(12L, new AdminBedUpdateRequest(Boolean.FALSE));

        assertThat(r.isActive()).isFalse();
        assertThat(r.occupant()).isNull();
    }
}
