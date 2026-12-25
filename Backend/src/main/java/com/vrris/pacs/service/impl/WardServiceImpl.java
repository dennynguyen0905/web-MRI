package com.vrris.pacs.service.impl;

import com.vrris.pacs.audit.Audited;
import com.vrris.pacs.dao.BedAssignmentDao;
import com.vrris.pacs.dao.BedDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.DeviceDao;
import com.vrris.pacs.dao.RoomDao;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.dto.request.WorklistFilterRequest;
import com.vrris.pacs.dto.response.WardBedResponse;
import com.vrris.pacs.dto.response.WardResponse;
import com.vrris.pacs.dto.response.WardRoomResponse;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.enums.DepartmentType;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.model.BedAssignment;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Device;
import com.vrris.pacs.rule.DepartmentTreeExpander;
import com.vrris.pacs.rule.WardTreeRule;
import com.vrris.pacs.service.WardService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class WardServiceImpl implements WardService {

    private final StudyDao studyDao;
    private final DepartmentDao departmentDao;
    private final DeviceDao deviceDao;
    private final RoomDao roomDao;
    private final BedDao bedDao;
    private final BedAssignmentDao bedAssignmentDao;

    public WardServiceImpl(StudyDao studyDao, DepartmentDao departmentDao, DeviceDao deviceDao, RoomDao roomDao,
                           BedDao bedDao, BedAssignmentDao bedAssignmentDao) {
        this.studyDao = studyDao;
        this.departmentDao = departmentDao;
        this.deviceDao = deviceDao;
        this.roomDao = roomDao;
        this.bedDao = bedDao;
        this.bedAssignmentDao = bedAssignmentDao;
    }

    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.STUDY)
    public List<WardResponse> getWardTree(WorklistFilterRequest filter) {
        List<WardTreeRule.WardInput> wards = clinicalWards();
        if (wards.isEmpty()) {
            return List.of();
        }

        List<StudyStatus> statuses = WorklistFilterSupport.resolveStatuses(filter);
        List<WardTreeRule.StudyLocation> studies = statuses != null && statuses.isEmpty()
                ? List.of()
                : studyDao.findLocations(new StudyDao.SearchCriteria(
                        WorklistFilterSupport.toFilterCriteria(filter, departmentDao, false), statuses,
                        1, Integer.MAX_VALUE, "scheduledAt", true))
                .stream()
                .map(r -> new WardTreeRule.StudyLocation(r.patientId(), r.orderingDepartmentId(), r.room(), r.bed()))
                .toList();

        List<WardTreeRule.RoomInput> rooms = roomDao.findAllOrdered().stream()
                .filter(r -> Boolean.TRUE.equals(r.getIsActive()))
                .map(r -> new WardTreeRule.RoomInput(r.getId(), r.getCode(), nz(r.getFloorNo()), r.getDepartmentId(),
                        Boolean.TRUE.equals(r.getIsFull())))
                .toList();
        List<WardTreeRule.BedInput> beds = bedDao.findAllOrdered().stream()
                .filter(b -> Boolean.TRUE.equals(b.getIsActive()))
                .map(b -> new WardTreeRule.BedInput(b.getId(), b.getRoomId(), b.getCode(), nz(b.getBedNo()),
                        Boolean.TRUE.equals(b.getIsOccupied())))
                .toList();
        Map<Long, Long> currentBedByPatient = new HashMap<>();
        for (BedAssignment a : bedAssignmentDao.findAllOpen()) {
            currentBedByPatient.put(a.getPatientId(), a.getBedId());
        }

        return WardTreeRule.build(wards, rooms, beds, currentBedByPatient, studies).stream()
                .map(WardServiceImpl::toResponse)
                .toList();
    }

    /** Khoa gốc đang dùng (loại KHOA) không có máy chụp nào trong cả nhánh — Cấp cứu, Nội, Ngoại… */
    private List<WardTreeRule.WardInput> clinicalWards() {
        List<Department> departments = departmentDao.findActiveOrderedByTree();
        List<DepartmentTreeExpander.Node> nodes = departments.stream()
                .map(d -> new DepartmentTreeExpander.Node(d.getId(), d.getParentId()))
                .toList();
        Set<Long> withDevices = deviceDao.findAllOrdered().stream()
                .map(Device::getDepartmentId)
                .collect(Collectors.toSet());
        return departments.stream()
                .filter(d -> d.getParentId() == null && d.getType() == DepartmentType.KHOA)
                .filter(d -> DepartmentTreeExpander.expand(nodes, List.of(d.getId())).stream()
                        .noneMatch(withDevices::contains))
                .sorted(Comparator.comparing((Department d) -> nz(d.getSortOrder())).thenComparing(Department::getId))
                .map(d -> new WardTreeRule.WardInput(d.getId(), d.getCode(), d.getName()))
                .toList();
    }

    private static WardResponse toResponse(WardTreeRule.WardNode w) {
        List<WardRoomResponse> rooms = w.rooms().stream()
                .map(r -> new WardRoomResponse(r.id(), r.code(), r.floorNo(), r.full(), r.bedCount(),
                        r.occupiedBedCount(), r.studyCount(),
                        r.beds().stream()
                                .map(b -> new WardBedResponse(b.id(), b.code(), b.bedNo(), b.occupied(), b.studyCount()))
                                .toList()))
                .toList();
        return new WardResponse(w.id(), w.code(), w.name(), w.roomCount(), w.bedCount(), w.occupiedBedCount(),
                w.studyCount(), rooms);
    }

    private static int nz(Integer v) {
        return v == null ? 0 : v;
    }
}
