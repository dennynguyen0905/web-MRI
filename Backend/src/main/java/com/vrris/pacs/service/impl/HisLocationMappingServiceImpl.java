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
 * Ánh xạ vị trí bệnh nhân do HIS gửi sang danh mục buồng/giường của RIS.
 *
 * Quy tắc:
 * <ol>
 *   <li>Khoa theo mã khoa HIS gửi: phải trùng mã của một khoa ĐANG DÙNG.</li>
 *   <li>Buồng và giường: phải đúng quy tắc đặt tên, có trong danh mục đang dùng, và giường phải thuộc
 *       buồng. Sai bước nào thì bỏ cả buồng lẫn giường kèm cảnh báo, vì RIS chỉ nhận khi đủ cả hai.</li>
 *   <li>Khoa cuối cùng: có cả hai nguồn và TRÙNG nhau thì lấy; chỉ có một nguồn thì lấy nguồn đó
 *       (khoa suy từ buồng khi HIS để trống mã khoa); KHÁC nhau thì lấy khoa theo mã HIS gửi và bỏ
 *       buồng/giường, vì không thể xếp giường ngoài khoa chỉ định; không có nguồn nào thì trả null.</li>
 * </ol>
 * Chỉ đọc danh mục, không ghi, nên không cần quyền xếp giường.
 */
@Service
public class HisLocationMappingServiceImpl implements HisLocationMappingService {

    private final DepartmentDao departmentDao;
    private final RoomDao roomDao;
    private final BedDao bedDao;

    /** Khởi tạo với các DAO tra cứu khoa, buồng, giường. */
    public HisLocationMappingServiceImpl(DepartmentDao departmentDao, RoomDao roomDao, BedDao bedDao) {
        this.departmentDao = departmentDao;
        this.roomDao = roomDao;
        this.bedDao = bedDao;
    }

    /** Ánh xạ một vị trí HIS sang khoa, buồng, giường hợp lệ của RIS, kèm danh sách cảnh báo. */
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
            // HIS chỉ gửi buồng, không gửi giường: không có gì để xếp, nhưng vẫn suy được khoa từ buồng.
            warn(warnings, HisLocationWarning.ROOM_WITHOUT_BED);
        }

        return new ResolvedLocation(departmentId,
                keepLocation ? roomEntity.get().getCode() : null,
                keepLocation ? bedEntity.get().getCode() : null,
                List.copyOf(warnings));
    }

    /** Tìm buồng trong danh mục; sai quy tắc hoặc không có thì thêm cảnh báo và trả rỗng. */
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

    /** Tìm giường trong danh mục; phải có buồng đã xác định và giường phải thuộc buồng đó. */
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
            // Buồng đã báo lỗi ở bước trên; không lặp cảnh báo thứ hai cho giường của buồng đó.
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

    /** Thêm cảnh báo nếu chưa có, giữ thứ tự phát hiện và không trùng. */
    private static void warn(List<HisLocationWarning> warnings, HisLocationWarning warning) {
        if (!warnings.contains(warning)) {
            warnings.add(warning);
        }
    }
}
