package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.BedDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.RoomDao;
import com.vrris.pacs.enums.DepartmentType;
import com.vrris.pacs.enums.HisLocationWarning;
import com.vrris.pacs.model.Bed;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Room;
import com.vrris.pacs.rule.RoomBedNamingRule;
import com.vrris.pacs.service.HisLocationMappingService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static com.vrris.pacs.service.impl.ServiceSupport.blankToNull;

/**
 * Quy tac (doc/17 muc 6):
 * <ol>
 *   <li>Khoa theo PV1-3 thanh phan 1: trung department.code cua khoa DANG DUNG, type KHOA.</li>
 *   <li>Buong/giuong: dung quy tac dat ten, co trong danh muc dang dung, giuong thuoc buong. Sai buoc nao
 *       thi bo ca buong lan giuong (RIS chi nhan du ca hai) kem canh bao.</li>
 *   <li>Khoa cuoi cung: neu co ca hai nguon va TRUNG nhau - lay; neu chi co mot - lay nguon do (khoa suy tu
 *       buong khi PV1-3 thanh phan 1 de trong); neu KHAC nhau - lay khoa theo PV1-3 thanh phan 1 va bo
 *       buong/giuong (khong the xep giuong ngoai khoa chi dinh); khong co nguon nao - null.</li>
 * </ol>
 * Chi doc danh muc, khong ghi, nen khong can quyen bed.assign.
 */
@Service
public class HisLocationMappingServiceImpl implements HisLocationMappingService {

    private final DepartmentDao departmentDao;
    private final RoomDao roomDao;
    private final BedDao bedDao;

    // Khoi tao service voi cac DAO tra cuu khoa, buong, giuong.
    public HisLocationMappingServiceImpl(DepartmentDao departmentDao, RoomDao roomDao, BedDao bedDao) {
        this.departmentDao = departmentDao;
        this.roomDao = roomDao;
        this.bedDao = bedDao;
    }

    // Anh xa PV1-3 (khoa ^ buong ^ giuong) sang danh muc RIS, tra ve khoa/buong/giuong hop le kem canh bao.
    @Override
    @Transactional(readOnly = true)
    public ResolvedLocation resolve(String pointOfCare, String room, String bed) {
        List<HisLocationWarning> warnings = new ArrayList<>();
        String poc = blankToNull(pointOfCare);
        String roomCode = blankToNull(room);
        String bedCode = blankToNull(bed);

        Optional<Department> pocDepartment = Optional.empty();
        if (poc != null) {
            pocDepartment = departmentDao.findActiveByCode(poc).filter(d -> d.getType() == DepartmentType.KHOA);
            if (pocDepartment.isEmpty()) {
                warn(warnings, HisLocationWarning.POINT_OF_CARE_UNKNOWN);
            }
        }

        Optional<Room> roomEntity = resolveRoom(roomCode, warnings);
        Optional<Bed> bedEntity = resolveBed(bedCode, roomCode, roomEntity.orElse(null), warnings);

        Long departmentId = null;
        boolean keepLocation = roomEntity.isPresent() && bedEntity.isPresent();
        Long pocId = pocDepartment.map(Department::getId).orElse(null);
        Long roomDepartmentId = roomEntity.map(Room::getDepartmentId).orElse(null);
        if (pocId != null && roomDepartmentId != null && !pocId.equals(roomDepartmentId)) {
            warn(warnings, HisLocationWarning.DEPARTMENT_ROOM_MISMATCH);
            keepLocation = false;
            departmentId = pocId;
        } else if (pocId != null) {
            departmentId = pocId;
        } else if (roomDepartmentId != null) {
            departmentId = roomDepartmentId;
        } else {
            warn(warnings, HisLocationWarning.DEPARTMENT_UNRESOLVED);
        }

        if (roomEntity.isPresent() && bedCode == null) {
            // HIS chi gui buong, khong gui giuong: khong co gi de xep (khoa van suy duoc tu buong).
            warn(warnings, HisLocationWarning.ROOM_WITHOUT_BED);
        }

        return new ResolvedLocation(departmentId,
                keepLocation ? roomEntity.get().getCode() : null,
                keepLocation ? bedEntity.get().getCode() : null,
                List.copyOf(warnings));
    }

    // Tim buong trong danh muc: sai quy tac hoac khong co -> canh bao va tra rong.
    private Optional<Room> resolveRoom(String roomCode, List<HisLocationWarning> warnings) {
        if (roomCode == null) {
            return Optional.empty();
        }
        if (!RoomBedNamingRule.isValidRoomCode(roomCode)) {
            warn(warnings, HisLocationWarning.ROOM_CODE_INVALID);
            return Optional.empty();
        }
        Optional<Room> found = roomDao.findByCode(roomCode).filter(r -> Boolean.TRUE.equals(r.getIsActive()));
        if (found.isEmpty()) {
            warn(warnings, HisLocationWarning.ROOM_NOT_FOUND);
        }
        return found;
    }

    // Tim giuong trong danh muc: phai co buong da xac dinh va giuong thuoc buong do.
    private Optional<Bed> resolveBed(String bedCode, String roomCode, Room room, List<HisLocationWarning> warnings) {
        if (bedCode == null) {
            return Optional.empty();
        }
        if (!RoomBedNamingRule.isValidBedCode(bedCode)) {
            warn(warnings, HisLocationWarning.BED_CODE_INVALID);
            return Optional.empty();
        }
        if (roomCode == null) {
            warn(warnings, HisLocationWarning.BED_WITHOUT_ROOM);
            return Optional.empty();
        }
        if (room == null) {
            // Buong da bao loi o buoc tren; khong lap canh bao thu hai cho giuong cua buong do.
            return Optional.empty();
        }
        if (!RoomBedNamingRule.bedBelongsToRoom(bedCode, roomCode)) {
            warn(warnings, HisLocationWarning.BED_NOT_IN_ROOM);
            return Optional.empty();
        }
        Optional<Bed> found = bedDao.findByCode(bedCode)
                .filter(b -> Boolean.TRUE.equals(b.getIsActive()) && b.getRoomId().equals(room.getId()));
        if (found.isEmpty()) {
            warn(warnings, HisLocationWarning.BED_NOT_FOUND);
        }
        return found;
    }

    // Them canh bao neu chua co (khong trung).
    private static void warn(List<HisLocationWarning> warnings, HisLocationWarning warning) {
        if (!warnings.contains(warning)) {
            warnings.add(warning);
        }
    }
}
