package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.BedAssignmentDao;
import com.vrris.pacs.dao.BedDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.DeviceDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dao.RoomDao;
import com.vrris.pacs.dao.ServiceItemDao;
import com.vrris.pacs.dto.request.AdminBedUpdateRequest;
import com.vrris.pacs.dto.request.AdminRoomCreateRequest;
import com.vrris.pacs.dto.response.AdminBedOverviewResponse;
import com.vrris.pacs.dto.response.AdminRoomOverviewResponse;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.Bed;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Room;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AdminCatalogServiceImplTest {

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
    }

    @Test
    void createRoom_derivesFloorAndCreatesInitialBeds() {
        Department dept = new Department();
        dept.setId(7L);
        when(roomDao.findByCode("405")).thenReturn(Optional.empty());
        when(departmentDao.findById(7L)).thenReturn(Optional.of(dept));
        when(roomDao.save(any(Room.class))).thenAnswer(inv -> {
            Room r = inv.getArgument(0);
            r.setId(10L);
            return r;
        });
        AtomicLong bedIdSeq = new AtomicLong(100L);
        when(bedDao.save(any(Bed.class))).thenAnswer(inv -> {
            Bed b = inv.getArgument(0);
            b.setId(bedIdSeq.getAndIncrement());
            return b;
        });

        AdminRoomOverviewResponse res = service.createRoom(new AdminRoomCreateRequest("405", 7L, 3, true));

        assertThat(res.code()).isEqualTo("405");
        assertThat(res.floorNo()).isEqualTo(4);
        assertThat(res.beds()).hasSize(3);
        assertThat(res.beds()).extracting(AdminBedOverviewResponse::code)
                .containsExactly("405.1", "405.2", "405.3");
    }

    @Test
    void createRoom_rejectsInvalidRoomCode() {
        assertThatThrownBy(() -> service.createRoom(new AdminRoomCreateRequest("01", 7L, 2, true)))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
                    assertThat(api.getCode()).isEqualTo("ROOM_CODE_INVALID");
                });
    }

    @Test
    void updateBed_blocksMaintenanceWhenOccupied() {
        Bed occupied = new Bed();
        occupied.setId(5L);
        occupied.setRoomId(1L);
        occupied.setCode("201.1");
        occupied.setBedNo(1);
        occupied.setIsActive(true);
        occupied.setIsOccupied(true);

        Room room = new Room();
        room.setId(1L);
        when(bedDao.findRoomIdByBedId(5L)).thenReturn(Optional.of(1L));
        when(roomDao.findByIdForUpdate(1L)).thenReturn(Optional.of(room));
        when(bedDao.findByIdForUpdate(5L)).thenReturn(Optional.of(occupied));

        assertThatThrownBy(() -> service.updateBed(5L, new AdminBedUpdateRequest(false)))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(api.getCode()).isEqualTo("BED_CURRENTLY_OCCUPIED");
                });
    }

    @Test
    void updateBed_recomputesRoomIsFullWhenLastFreeBedSetInactive() {
        Bed occupiedBed = new Bed();
        occupiedBed.setId(1L);
        occupiedBed.setRoomId(10L);
        occupiedBed.setCode("201.1");
        occupiedBed.setBedNo(1);
        occupiedBed.setIsActive(true);
        occupiedBed.setIsOccupied(true);

        Bed freeBed = new Bed();
        freeBed.setId(2L);
        freeBed.setRoomId(10L);
        freeBed.setCode("201.2");
        freeBed.setBedNo(2);
        freeBed.setIsActive(true);
        freeBed.setIsOccupied(false);

        Room room = new Room();
        room.setId(10L);
        room.setCode("201");
        room.setIsActive(true);
        room.setIsFull(false);

        when(bedDao.findRoomIdByBedId(2L)).thenReturn(Optional.of(10L));
        when(bedDao.findByIdForUpdate(2L)).thenReturn(Optional.of(freeBed));
        when(bedDao.save(any(Bed.class))).thenAnswer(inv -> inv.getArgument(0));
        when(roomDao.findByIdForUpdate(10L)).thenReturn(Optional.of(room));
        when(bedDao.findByRoomIdForUpdate(10L)).thenReturn(List.of(occupiedBed, freeBed));
        when(roomDao.save(any(Room.class))).thenAnswer(inv -> inv.getArgument(0));

        AdminBedOverviewResponse res = service.updateBed(2L, new AdminBedUpdateRequest(false));

        assertThat(res.isActive()).isFalse();
        assertThat(room.getIsFull()).isTrue();
    }
}
