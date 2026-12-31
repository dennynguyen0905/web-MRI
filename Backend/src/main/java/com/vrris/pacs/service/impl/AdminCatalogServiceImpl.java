package com.vrris.pacs.service.impl;

import com.vrris.pacs.audit.Audited;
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
import com.vrris.pacs.dto.response.AdminBedOccupantResponse;
import com.vrris.pacs.dto.response.AdminBedOverviewResponse;
import com.vrris.pacs.dto.response.AdminDepartmentResponse;
import com.vrris.pacs.dto.response.AdminDeviceResponse;
import com.vrris.pacs.dto.response.AdminRoomOverviewResponse;
import com.vrris.pacs.dto.response.AdminServiceItemResponse;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.enums.DepartmentType;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.Bed;
import com.vrris.pacs.model.BedAssignment;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Device;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Room;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.rule.RoomBedNamingRule;
import com.vrris.pacs.rule.RoomOccupancyRule;
import com.vrris.pacs.service.AdminCatalogService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static com.vrris.pacs.service.impl.ServiceSupport.blankToNull;

/** Quản trị danh mục gốc: khoa/nhóm, thiết bị chụp, dịch vụ kỹ thuật và buồng/giường nội trú. */
@Service
public class AdminCatalogServiceImpl implements AdminCatalogService {

    private static final int MAX_INITIAL_BEDS = 20;

    private final DepartmentDao departmentDao;
    private final DeviceDao deviceDao;
    private final ServiceItemDao serviceItemDao;
    private final RoomDao roomDao;
    private final BedDao bedDao;
    private final BedAssignmentDao bedAssignmentDao;
    private final PatientDao patientDao;

    public AdminCatalogServiceImpl(DepartmentDao departmentDao, DeviceDao deviceDao,
                                   ServiceItemDao serviceItemDao, RoomDao roomDao,
                                   BedDao bedDao, BedAssignmentDao bedAssignmentDao, PatientDao patientDao) {
        this.departmentDao = departmentDao;
        this.deviceDao = deviceDao;
        this.serviceItemDao = serviceItemDao;
        this.roomDao = roomDao;
        this.bedDao = bedDao;
        this.bedAssignmentDao = bedAssignmentDao;
        this.patientDao = patientDao;
    }

    /* ----------------------------------------------------------- Departments */

    @Override
    @Transactional(readOnly = true)
    public List<AdminDepartmentResponse> listDepartments() {
        return departmentDao.findAllOrderedByTree().stream()
                .map(AdminCatalogServiceImpl::toDepartmentResponse)
                .toList();
    }

    @Override
    @Transactional
    public AdminDepartmentResponse createDepartment(AdminDepartmentCreateRequest request) {
        String code = request.code().trim().toUpperCase(Locale.ROOT);
        if (departmentDao.findByCode(code).isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "DEPARTMENT_DUPLICATE_CODE",
                    "Ma khoa/nhom '" + code + "' da ton tai");
        }
        validateParentDepartment(null, request.parentId(), request.type());

        Department entity = new Department();
        entity.setCode(code);
        entity.setName(request.name().trim());
        entity.setParentId(request.parentId());
        entity.setType(request.type());
        entity.setSortOrder(request.sortOrder() == null ? 0 : request.sortOrder());
        entity.setIsActive(request.isActive() == null ? Boolean.TRUE : request.isActive());

        return toDepartmentResponse(departmentDao.save(entity));
    }

    @Override
    @Transactional
    public AdminDepartmentResponse updateDepartment(Long id, AdminDepartmentUpdateRequest request) {
        Department entity = departmentDao.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "DEPARTMENT_NOT_FOUND",
                        "Khong tim thay khoa/nhom id=" + id));

        DepartmentType nextType = request.type() != null ? request.type() : entity.getType();
        Long nextParentId = Boolean.TRUE.equals(request.clearParent())
                ? null
                : (request.parentId() != null ? request.parentId() : entity.getParentId());
        validateParentDepartment(id, nextParentId, nextType);

        if (request.name() != null) {
            String trimmed = request.name().trim();
            if (trimmed.isEmpty()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Ten khoa/nhom khong duoc rong");
            }
            entity.setName(trimmed);
        }
        entity.setType(nextType);
        entity.setParentId(nextParentId);
        if (request.sortOrder() != null) {
            entity.setSortOrder(request.sortOrder());
        }
        if (request.isActive() != null) {
            entity.setIsActive(request.isActive());
        }

        return toDepartmentResponse(departmentDao.save(entity));
    }

    private void validateParentDepartment(Long selfId, Long parentId, DepartmentType type) {
        if (parentId != null && parentId.equals(selfId)) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "DEPARTMENT_INVALID_PARENT",
                    "Khoa/nhom khong the tu chon chinh minh lam khoa cha");
        }
        if (type == DepartmentType.NHOM && parentId == null) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "DEPARTMENT_PARENT_REQUIRED",
                    "Nhom chuyen mon phai thuoc mot khoa cha");
        }
        if (parentId != null && departmentDao.findById(parentId).isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "DEPARTMENT_PARENT_NOT_FOUND",
                    "Khong tim thay khoa cha id=" + parentId);
        }
    }

    /* --------------------------------------------------------------- Devices */

    @Override
    @Transactional(readOnly = true)
    public List<AdminDeviceResponse> listDevices() {
        return deviceDao.findAllOrdered().stream()
                .map(AdminCatalogServiceImpl::toDeviceResponse)
                .toList();
    }

    @Override
    @Transactional
    public AdminDeviceResponse createDevice(AdminDeviceCreateRequest request) {
        String code = request.code().trim().toUpperCase(Locale.ROOT);
        if (deviceDao.findByCode(code).isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "DEVICE_DUPLICATE_CODE",
                    "Ma may chup '" + code + "' da ton tai");
        }
        if (departmentDao.findById(request.departmentId()).isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "DEVICE_DEPARTMENT_NOT_FOUND",
                    "Khong tim thay khoa/nhom id=" + request.departmentId());
        }

        Device entity = new Device();
        entity.setCode(code);
        entity.setName(request.name().trim());
        entity.setModality(request.modality());
        entity.setDepartmentId(request.departmentId());
        entity.setAeTitle(blankToNull(request.aeTitle()));
        entity.setStationName(blankToNull(request.stationName()));
        entity.setIsActive(request.isActive() == null ? Boolean.TRUE : request.isActive());

        return toDeviceResponse(deviceDao.save(entity));
    }

    @Override
    @Transactional
    public AdminDeviceResponse updateDevice(Long id, AdminDeviceUpdateRequest request) {
        Device entity = deviceDao.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "DEVICE_NOT_FOUND",
                        "Khong tim thay may chup id=" + id));

        if (request.name() != null) {
            String trimmed = request.name().trim();
            if (trimmed.isEmpty()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Ten may chup khong duoc rong");
            }
            entity.setName(trimmed);
        }
        if (request.modality() != null) {
            entity.setModality(request.modality());
        }
        if (request.departmentId() != null) {
            if (departmentDao.findById(request.departmentId()).isEmpty()) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "DEVICE_DEPARTMENT_NOT_FOUND",
                        "Khong tim thay khoa/nhom id=" + request.departmentId());
            }
            entity.setDepartmentId(request.departmentId());
        }
        if (request.aeTitle() != null) {
            entity.setAeTitle(blankToNull(request.aeTitle()));
        }
        if (request.stationName() != null) {
            entity.setStationName(blankToNull(request.stationName()));
        }
        if (request.isActive() != null) {
            entity.setIsActive(request.isActive());
        }

        return toDeviceResponse(deviceDao.save(entity));
    }

    /* --------------------------------------------------------- Service Items */

    @Override
    @Transactional(readOnly = true)
    public List<AdminServiceItemResponse> listServiceItems() {
        return serviceItemDao.findAllOrdered().stream()
                .map(AdminCatalogServiceImpl::toServiceItemResponse)
                .toList();
    }

    @Override
    @Transactional
    public AdminServiceItemResponse createServiceItem(AdminServiceItemCreateRequest request) {
        String code = request.code().trim().toUpperCase(Locale.ROOT);
        if (serviceItemDao.findByCode(code).isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "SERVICE_ITEM_DUPLICATE_CODE",
                    "Ma dich vu '" + code + "' da ton tai");
        }

        ServiceItem entity = new ServiceItem();
        entity.setCode(code);
        entity.setName(request.name().trim());
        entity.setModality(request.modality());
        entity.setBodyPart(blankToNull(request.bodyPart()));
        entity.setIsActive(request.isActive() == null ? Boolean.TRUE : request.isActive());

        return toServiceItemResponse(serviceItemDao.save(entity));
    }

    @Override
    @Transactional
    public AdminServiceItemResponse updateServiceItem(Long id, AdminServiceItemUpdateRequest request) {
        ServiceItem entity = serviceItemDao.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "SERVICE_ITEM_NOT_FOUND",
                        "Khong tim thay dich vu id=" + id));

        if (request.name() != null) {
            String trimmed = request.name().trim();
            if (trimmed.isEmpty()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Ten dich vu khong duoc rong");
            }
            entity.setName(trimmed);
        }
        if (request.modality() != null) {
            entity.setModality(request.modality());
        }
        if (request.bodyPart() != null) {
            entity.setBodyPart(blankToNull(request.bodyPart()));
        }
        if (request.isActive() != null) {
            entity.setIsActive(request.isActive());
        }

        return toServiceItemResponse(serviceItemDao.save(entity));
    }

    /* ---------------------------------------------------------- Rooms & Beds */

    /** Sơ đồ buồng/giường kèm người đang nằm: là đọc dữ liệu bệnh nhân nên phải ghi audit (doc/09 S-17). */
    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.BED_ASSIGNMENT)
    public List<AdminRoomOverviewResponse> listRoomsOverview(Long departmentId) {
        List<Room> rooms = roomDao.findAllOrdered().stream()
                .filter(r -> departmentId == null || departmentId.equals(r.getDepartmentId()))
                .toList();

        List<Bed> allBeds = bedDao.findAllOrdered();
        Map<Long, List<Bed>> bedsByRoom = new HashMap<>();
        for (Bed bed : allBeds) {
            bedsByRoom.computeIfAbsent(bed.getRoomId(), k -> new ArrayList<>()).add(bed);
        }

        Map<Long, AdminBedOccupantResponse> occupantByBedId = buildOccupantMap();

        return rooms.stream()
                .map(room -> toRoomOverview(room, bedsByRoom.getOrDefault(room.getId(), List.of()), occupantByBedId))
                .toList();
    }

    @Override
    @Transactional
    public AdminRoomOverviewResponse createRoom(AdminRoomCreateRequest request) {
        String code = request.code().trim();
        if (!RoomBedNamingRule.isValidRoomCode(code)) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "ROOM_CODE_INVALID",
                    "Ma buong '" + code + "' sai quy tac (tang + so phong 2 chu so, vi du 103, 1103)");
        }
        if (roomDao.findByCode(code).isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "ROOM_DUPLICATE_CODE",
                    "Ma buong '" + code + "' da ton tai");
        }
        if (departmentDao.findById(request.departmentId()).isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "ROOM_DEPARTMENT_NOT_FOUND",
                    "Khong tim thay khoa id=" + request.departmentId());
        }

        int initialBeds = request.initialBedCount() == null ? 0 : request.initialBedCount();
        if (initialBeds < 0 || initialBeds > MAX_INITIAL_BEDS) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "So giuong khoi tao phai tu 0 den " + MAX_INITIAL_BEDS);
        }

        Room room = new Room();
        room.setCode(code);
        room.setFloorNo(RoomBedNamingRule.floorOf(code));
        room.setDepartmentId(request.departmentId());
        room.setIsActive(request.isActive() == null ? Boolean.TRUE : request.isActive());
        room.setIsFull(Boolean.FALSE);
        Room savedRoom = roomDao.save(room);

        List<Bed> createdBeds = new ArrayList<>();
        for (int bedNo = 1; bedNo <= initialBeds; bedNo++) {
            Bed bed = new Bed();
            bed.setRoomId(savedRoom.getId());
            bed.setBedNo(bedNo);
            bed.setCode(RoomBedNamingRule.bedCode(savedRoom.getCode(), bedNo));
            bed.setIsActive(Boolean.TRUE);
            bed.setIsOccupied(Boolean.FALSE);
            createdBeds.add(bedDao.save(bed));
        }

        return toRoomOverview(savedRoom, createdBeds, Map.of());
    }

    @Override
    @Transactional
    public AdminRoomOverviewResponse updateRoom(Long id, AdminRoomUpdateRequest request) {
        Room room = lockRoom(id);

        List<Bed> beds = bedDao.findByRoomIdForUpdate(room.getId());
        if (Boolean.FALSE.equals(request.isActive())) {
            boolean hasOccupied = beds.stream().anyMatch(b -> Boolean.TRUE.equals(b.getIsOccupied()));
            if (hasOccupied) {
                throw new ApiException(HttpStatus.CONFLICT, "ROOM_HAS_OCCUPIED_BEDS",
                        "Buong " + room.getCode() + " dang co benh nhan nam, can tra giuong truoc khi ngung dung");
            }
        }
        if (request.departmentId() != null) {
            if (departmentDao.findById(request.departmentId()).isEmpty()) {
                throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "ROOM_DEPARTMENT_NOT_FOUND",
                        "Khong tim thay khoa id=" + request.departmentId());
            }
            room.setDepartmentId(request.departmentId());
        }
        if (request.isActive() != null) {
            room.setIsActive(request.isActive());
        }

        Room saved = roomDao.save(room);
        return toRoomOverview(saved, beds, buildOccupantMap());
    }

    @Override
    @Transactional
    public AdminBedOverviewResponse createBed(Long roomId, AdminBedCreateRequest request) {
        Room room = lockRoom(roomId);

        int bedNo = request.bedNo();
        if (bedNo < 1) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "BED_CODE_INVALID",
                    "So giuong phai >= 1");
        }
        String code = RoomBedNamingRule.bedCode(room.getCode(), bedNo);
        if (bedDao.findByCode(code).isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "BED_DUPLICATE_CODE",
                    "Giuong '" + code + "' da ton tai");
        }

        Bed bed = new Bed();
        bed.setRoomId(room.getId());
        bed.setBedNo(bedNo);
        bed.setCode(code);
        bed.setIsActive(request.isActive() == null ? Boolean.TRUE : request.isActive());
        bed.setIsOccupied(Boolean.FALSE);
        Bed savedBed = bedDao.save(bed);

        recomputeRoomFull(room);
        return new AdminBedOverviewResponse(
                savedBed.getId(), savedBed.getRoomId(), savedBed.getCode(), savedBed.getBedNo(),
                savedBed.getIsActive(), savedBed.getIsOccupied(), null
        );
    }

    @Override
    @Transactional
    public AdminBedOverviewResponse updateBed(Long id, AdminBedUpdateRequest request) {
        // Khóa buồng trước, giường sau - cùng thứ tự với BedAssignmentServiceImpl để không deadlock.
        Room room = lockRoom(bedDao.findRoomIdByBedId(id).orElseThrow(() -> bedNotFound(id)));
        Bed bed = bedDao.findByIdForUpdate(id).orElseThrow(() -> bedNotFound(id));

        if (Boolean.FALSE.equals(request.isActive()) && Boolean.TRUE.equals(bed.getIsOccupied())) {
            throw new ApiException(HttpStatus.CONFLICT, "BED_CURRENTLY_OCCUPIED",
                    "Giuong " + bed.getCode() + " dang co benh nhan nam, can tra giuong truoc khi bao tri");
        }

        bed.setIsActive(request.isActive());
        Bed savedBed = bedDao.save(bed);

        recomputeRoomFull(room);

        AdminBedOccupantResponse occupant = Boolean.TRUE.equals(savedBed.getIsOccupied())
                ? buildOccupantMap().get(savedBed.getId()) : null;

        return new AdminBedOverviewResponse(
                savedBed.getId(), savedBed.getRoomId(), savedBed.getCode(), savedBed.getBedNo(),
                savedBed.getIsActive(), savedBed.getIsOccupied(), occupant
        );
    }

    /**
     * Khóa buồng và đọc lại dữ liệu mới nhất; buồng không tồn tại thì trả 404.
     *
     * Mọi thao tác sửa buồng/giường ở lớp này phải khóa buồng trước: người khác có thể đang xếp giường cùng lúc,
     * ghi từ bản đọc cũ sẽ đè mất cờ is_occupied / is_full vừa cập nhật (doc/17 mục 4.4).
     */
    private Room lockRoom(Long roomId) {
        return roomDao.findByIdForUpdate(roomId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "ROOM_NOT_FOUND",
                        "Khong tim thay buong id=" + roomId));
    }

    private static ApiException bedNotFound(Long bedId) {
        return new ApiException(HttpStatus.NOT_FOUND, "BED_NOT_FOUND", "Khong tim thay giuong id=" + bedId);
    }

    /** Tính lại cờ buồng hết chỗ từ các giường đọc kèm khóa; buồng phải được khóa trước. */
    private void recomputeRoomFull(Room room) {
        List<Bed> beds = bedDao.findByRoomIdForUpdate(room.getId());
        int activeBeds = 0;
        int occupiedActiveBeds = 0;
        for (Bed bed : beds) {
            if (Boolean.TRUE.equals(bed.getIsActive())) {
                activeBeds++;
                if (Boolean.TRUE.equals(bed.getIsOccupied())) {
                    occupiedActiveBeds++;
                }
            }
        }
        room.setIsFull(RoomOccupancyRule.isFull(activeBeds, occupiedActiveBeds));
        roomDao.save(room);
    }

    private Map<Long, AdminBedOccupantResponse> buildOccupantMap() {
        List<BedAssignment> openAssignments = bedAssignmentDao.findAllOpen();
        Map<Long, AdminBedOccupantResponse> result = new HashMap<>();
        for (BedAssignment assignment : openAssignments) {
            Patient patient = patientDao.findById(assignment.getPatientId()).orElse(null);
            result.put(assignment.getBedId(), new AdminBedOccupantResponse(
                    assignment.getId(),
                    assignment.getPatientId(),
                    patient != null ? patient.getPatientCode() : ("BN#" + assignment.getPatientId()),
                    patient != null ? patient.getFullName() : "Không rõ",
                    assignment.getVisitCode(),
                    assignment.getAssignedAt()
            ));
        }
        return result;
    }

    private static AdminRoomOverviewResponse toRoomOverview(Room room, List<Bed> beds,
                                                            Map<Long, AdminBedOccupantResponse> occupantByBedId) {
        List<AdminBedOverviewResponse> bedResponses = beds.stream()
                .map(b -> new AdminBedOverviewResponse(
                        b.getId(),
                        b.getRoomId(),
                        b.getCode(),
                        b.getBedNo(),
                        b.getIsActive(),
                        b.getIsOccupied(),
                        Boolean.TRUE.equals(b.getIsOccupied()) ? occupantByBedId.get(b.getId()) : null
                ))
                .toList();
        return new AdminRoomOverviewResponse(
                room.getId(),
                room.getCode(),
                room.getFloorNo(),
                room.getDepartmentId(),
                room.getIsActive(),
                room.getIsFull(),
                bedResponses
        );
    }

    private static AdminDepartmentResponse toDepartmentResponse(Department d) {
        return new AdminDepartmentResponse(
                d.getId(), d.getCode(), d.getName(), d.getParentId(), d.getType(), d.getSortOrder(), d.getIsActive());
    }

    private static AdminDeviceResponse toDeviceResponse(Device d) {
        return new AdminDeviceResponse(
                d.getId(), d.getCode(), d.getName(), d.getModality(),
                d.getDepartmentId(), d.getAeTitle(), d.getStationName(), d.getIsActive());
    }

    private static AdminServiceItemResponse toServiceItemResponse(ServiceItem s) {
        return new AdminServiceItemResponse(
                s.getId(), s.getCode(), s.getName(), s.getModality(), s.getBodyPart(), s.getIsActive());
    }
}
