package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.BedAssignmentDao;
import com.vrris.pacs.dao.BedDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.DeviceDao;
import com.vrris.pacs.dao.RoomDao;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.dto.request.WorklistFilterRequest;
import com.vrris.pacs.dto.response.WardResponse;
import com.vrris.pacs.enums.DepartmentType;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Device;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Chọn khoa lâm sàng: khoa gốc loại KHOA, không có máy chụp ở chính nó hay ở nhóm con. */
class WardServiceImplTest {

    private final StudyDao studyDao = mock(StudyDao.class);
    private final DepartmentDao departmentDao = mock(DepartmentDao.class);
    private final DeviceDao deviceDao = mock(DeviceDao.class);
    private final RoomDao roomDao = mock(RoomDao.class);
    private final BedDao bedDao = mock(BedDao.class);
    private final BedAssignmentDao bedAssignmentDao = mock(BedAssignmentDao.class);
    private final WardServiceImpl service =
            new WardServiceImpl(studyDao, departmentDao, deviceDao, roomDao, bedDao, bedAssignmentDao);

    private static Department dept(long id, String code, Long parentId, DepartmentType type, Integer sort) {
        Department d = new Department();
        d.setId(id);
        d.setCode(code);
        d.setName("Khoa " + code);
        d.setParentId(parentId);
        d.setType(type);
        d.setSortOrder(sort);
        d.setIsActive(true);
        return d;
    }

    private static Device device(long departmentId) {
        Device d = new Device();
        d.setDepartmentId(departmentId);
        return d;
    }

    private static WorklistFilterRequest noFilter() {
        return new WorklistFilterRequest(null, null, null, null, null, null, null, null, null, null, null, null, null);
    }

    @Test
    void khong_co_khoa_lam_sang_thi_tra_rong_va_khong_truy_van_ca() {
        // CDHA có máy ở nhóm con (X-quang) nên không phải khoa lâm sàng.
        when(departmentDao.findActiveOrderedByTree()).thenReturn(List.of(
                dept(1, "CDHA", null, DepartmentType.KHOA, 1), dept(2, "CDHA_XQ", 1L, DepartmentType.NHOM, 1)));
        when(deviceDao.findAllOrdered()).thenReturn(List.of(device(2)));

        assertThat(service.getWardTree(noFilter())).isEmpty();
        verify(studyDao, never()).findLocations(any());
    }

    @Test
    void chi_lay_khoa_goc_loai_KHOA_khong_co_may_sap_theo_thu_tu_hien_thi() {
        when(departmentDao.findActiveOrderedByTree()).thenReturn(List.of(
                dept(1, "CDHA", null, DepartmentType.KHOA, 1),
                dept(8, "NGOAI", null, DepartmentType.KHOA, 4),
                dept(6, "CC", null, DepartmentType.KHOA, null),
                dept(9, "NHOM_LE", null, DepartmentType.NHOM, 2),
                dept(10, "CON", 8L, DepartmentType.NHOM, 1)));
        when(deviceDao.findAllOrdered()).thenReturn(List.of(device(1)));
        when(studyDao.findLocations(any())).thenReturn(List.of(new StudyDao.StudyLocationRow(5L, 6L, null, null)));
        when(roomDao.findAllOrdered()).thenReturn(List.of());
        when(bedDao.findAllOrdered()).thenReturn(List.of());
        when(bedAssignmentDao.findAllOpen()).thenReturn(List.of());

        List<WardResponse> wards = service.getWardTree(noFilter());

        assertThat(wards).extracting(WardResponse::code).containsExactly("CC", "NGOAI");
        assertThat(wards.get(0).studyCount()).isEqualTo(1);
        assertThat(wards.get(1).studyCount()).isZero();
    }
}
