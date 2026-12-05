package com.vrris.pacs.service.impl;

import com.vrris.pacs.audit.AuditContext;
import com.vrris.pacs.audit.Audited;
import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dao.BedAssignmentDao;
import com.vrris.pacs.dao.BedDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dao.RoomDao;
import com.vrris.pacs.dto.request.BedAssignRequest;
import com.vrris.pacs.dto.response.BedAssignmentResponse;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.enums.PatientClass;
import com.vrris.pacs.enums.UserRole;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.mapper.BedAssignmentMapper;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.Bed;
import com.vrris.pacs.model.BedAssignment;
import com.vrris.pacs.model.Room;
import com.vrris.pacs.rule.RoomBedNamingRule;
import com.vrris.pacs.rule.RoomOccupancyRule;
import com.vrris.pacs.service.BedAssignmentService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeSet;

import static com.vrris.pacs.service.impl.ServiceSupport.blankToNull;
import static com.vrris.pacs.service.impl.ServiceSupport.currentAuth;
import static com.vrris.pacs.service.impl.ServiceSupport.currentUser;
import static com.vrris.pacs.service.impl.ServiceSupport.hasAnyAuthority;

/**
 * Nghiệp vụ xếp, chuyển và trả giường.
 *
 * <p><b>Khóa và thứ tự khóa.</b> Mọi thao tác đổi chủ giường đều theo đúng năm bước: (1) tra room_id
 * của các giường liên quan bằng truy vấn không khóa, (2) khóa các BUỒNG theo id tăng dần nên không
 * deadlock, (3) đọc lại giường và đợt nằm bằng truy vấn có khóa để lấy dữ liệu mới nhất, (4) sửa,
 * (5) tính lại cờ buồng hết chỗ. Khóa ở mức buồng nên hai người cùng chọn giường trống cuối cùng của
 * một buồng sẽ xếp hàng, người đến sau nhận 409 BED_OCCUPIED. Ràng buộc UNIQUE ở CSDL là lớp chặn
 * cuối nếu có đường ghi nào quên khóa.
 *
 * <p>Hai cờ bed.is_occupied và room.is_full chỉ là bản lưu nhanh, luôn được đặt lại trong CÙNG giao
 * dịch với bed_assignment. Audit ghi bằng AOP, không gọi tay.
 */
@Service
public class BedAssignmentServiceImpl implements BedAssignmentService {

    private final BedDao bedDao;
    private final RoomDao roomDao;
    private final BedAssignmentDao bedAssignmentDao;
    private final PatientDao patientDao;
    private final AppUserDao appUserDao;
    private final BedAssignmentMapper bedAssignmentMapper;
    private final Clock clock;

    /** Khởi tạo với các DAO và mapper liên quan đến buồng, giường và đợt nằm. */
    public BedAssignmentServiceImpl(BedDao bedDao, RoomDao roomDao, BedAssignmentDao bedAssignmentDao,
                                    PatientDao patientDao, AppUserDao appUserDao,
                                    BedAssignmentMapper bedAssignmentMapper, Clock clock) {
        this.bedDao = bedDao;
        this.roomDao = roomDao;
        this.bedAssignmentDao = bedAssignmentDao;
        this.patientDao = patientDao;
        this.appUserDao = appUserDao;
        this.bedAssignmentMapper = bedAssignmentMapper;
        this.clock = clock;
    }

    /** Xếp bệnh nhân vào giường, hoặc chuyển giường nếu đang nằm giường khác; giường có người khác thì 409. */
    @Override
    @Transactional
    @Audited(action = AuditAction.CREATE, entityType = AuditEntityType.BED_ASSIGNMENT)
    public BedAssignmentResponse assign(Long bedId, BedAssignRequest request) {
        if (patientDao.findById(request.patientId()).isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "BED_ASSIGNMENT_PATIENT_NOT_FOUND",
                    "Khong tim thay benh nhan id=" + request.patientId());
        }
        // Khai báo patient_id cho audit, không để aspect tự suy ra.
        AuditContext.recordPatientId(request.patientId());
        return placeInBed(request.patientId(), blankToNull(request.visitCode()), bedId);
    }

    /** Trả giường: đóng đợt nằm đang mở, đặt lại cờ giường trống và tính lại cờ buồng hết chỗ. */
    @Override
    @Transactional
    @Audited(action = AuditAction.UPDATE, entityType = AuditEntityType.BED_ASSIGNMENT)
    public BedAssignmentResponse release(Long bedId) {
        BedAssignmentResponse released = doRelease(bedId);
        AuditContext.recordPatientId(released.patientId());
        return released;
    }

    /** Trả giường cho bệnh nhân khi chỉ định chuyển sang ngoại trú, chỉ khi họ đang nằm đúng giường đó. */
    @Override
    @Transactional
    @Audited(action = AuditAction.UPDATE, entityType = AuditEntityType.BED_ASSIGNMENT, patientIdArg = 0)
    public Optional<BedAssignmentResponse> releaseIfPatientAt(Long patientId, String bedCode) {
        String code = blankToNull(bedCode);
        if (code == null) {
            return Optional.empty();
        }
        Optional<Long> currentBedId = bedAssignmentDao.findOpenBedIdByPatientId(patientId);
        if (currentBedId.isEmpty()) {
            return Optional.empty();
        }
        Optional<Bed> currentBed = bedDao.findById(currentBedId.get()).filter(b -> b.getCode().equals(code));
        if (currentBed.isEmpty()) {
            return Optional.empty();
        }
        try {
            return Optional.of(doRelease(currentBed.get().getId()));
        } catch (ApiException e) {
            if ("BED_NOT_OCCUPIED".equals(e.getCode())) {
                // Người khác vừa trả giường giữa lúc đọc và lúc khóa: mục tiêu đã đạt, không phải lỗi.
                return Optional.empty();
            }
            throw e;
        }
    }

    /** Lõi của việc trả giường: khóa buồng, khóa giường và đợt nằm, đóng đợt, rồi tính lại cờ. */
    private BedAssignmentResponse doRelease(Long bedId) {
        Long roomId = bedDao.findRoomIdByBedId(bedId).orElseThrow(() -> bedNotFound(bedId));
        Room room = lockRoom(roomId);
        Bed bed = bedDao.findByIdForUpdate(bedId).orElseThrow(() -> bedNotFound(bedId));

        BedAssignment open = bedAssignmentDao.findOpenByBedIdForUpdate(bedId)
                .orElseThrow(() -> new ApiException(HttpStatus.CONFLICT, "BED_NOT_OCCUPIED",
                        "Giuong " + bed.getCode() + " hien khong co benh nhan."));

        open.setReleasedAt(LocalDateTime.now(clock));
        open.setReleasedBy(currentUserId());
        bedAssignmentDao.save(open);
        bed.setIsOccupied(false);
        bedDao.save(bed);
        bedAssignmentDao.flush();

        recomputeRoomFull(room);
        return bedAssignmentMapper.toResponse(open, bed.getCode(), room.getCode());
    }

    /** Kiểm cặp mã buồng/giường của chỉ định rồi xếp hoặc chuyển bệnh nhân nội trú vào giường đó. */
    @Override
    @Transactional
    @Audited(action = AuditAction.UPDATE, entityType = AuditEntityType.BED_ASSIGNMENT, patientIdArg = 0)
    public BedAssignmentResponse placePatientForOrder(Long patientId, String visitCode, Long orderingDepartmentId,
                                                      PatientClass patientClass, String roomCode, String bedCode) {
        // Thứ tự kiểm: vai trò (403), rồi định dạng và nghiệp vụ (422), rồi tranh chấp (409).
        requireBedPermission();

        String room = blankToNull(roomCode);
        String bed = blankToNull(bedCode);
        if (patientClass != PatientClass.INPATIENT) {
            throw unprocessable("ORDER_LOCATION_ONLY_INPATIENT",
                    "Chi benh nhan noi tru moi duoc chon buong/giuong.");
        }
        if (room == null || bed == null) {
            throw unprocessable("ORDER_LOCATION_INCOMPLETE",
                    "Phai chon du ca buong va giuong (hoac bo trong ca hai).");
        }
        if (!RoomBedNamingRule.isValidRoomCode(room)) {
            throw unprocessable("ROOM_CODE_INVALID",
                    "Ma buong '" + room + "' sai quy tac (tang + so phong 2 chu so, vi du 103).");
        }
        if (!RoomBedNamingRule.isValidBedCode(bed)) {
            throw unprocessable("BED_CODE_INVALID",
                    "Ma giuong '" + bed + "' sai quy tac (ma buong.so giuong, vi du 103.2).");
        }
        if (!RoomBedNamingRule.bedBelongsToRoom(bed, room)) {
            throw unprocessable("BED_NOT_IN_ROOM", "Giuong " + bed + " khong thuoc buong " + room + ".");
        }

        Room roomEntity = roomDao.findByCode(room)
                .filter(r -> Boolean.TRUE.equals(r.getIsActive()))
                .orElseThrow(() -> unprocessable("ROOM_NOT_FOUND", "Khong co buong '" + room + "' trong danh muc."));
        if (!roomEntity.getDepartmentId().equals(orderingDepartmentId)) {
            throw unprocessable("ROOM_NOT_IN_DEPARTMENT",
                    "Buong " + room + " khong thuoc khoa chi dinh.");
        }
        Bed bedEntity = bedDao.findByCode(bed)
                .orElseThrow(() -> unprocessable("BED_NOT_FOUND", "Khong co giuong '" + bed + "' trong danh muc."));
        if (!bedEntity.getRoomId().equals(roomEntity.getId())) {
            throw unprocessable("BED_NOT_IN_ROOM", "Giuong " + bed + " khong thuoc buong " + room + ".");
        }

        return placeInBed(patientId, blankToNull(visitCode), bedEntity.getId());
    }

    /** Lõi của việc xếp và chuyển giường; thứ tự khóa xem javadoc của lớp. */
    private BedAssignmentResponse placeInBed(Long patientId, String visitCode, Long bedId) {
        Long roomId = bedDao.findRoomIdByBedId(bedId).orElseThrow(() -> bedNotFound(bedId));
        Optional<Long> currentRoomId = bedAssignmentDao.findOpenBedIdByPatientId(patientId)
                .flatMap(bedDao::findRoomIdByBedId);

        // Khóa theo id tăng dần để hai lượt chuyển giường chéo nhau không deadlock.
        TreeSet<Long> roomIds = new TreeSet<>();
        roomIds.add(roomId);
        currentRoomId.ifPresent(roomIds::add);
        Map<Long, Room> lockedRooms = new LinkedHashMap<>();
        for (Long id : roomIds) {
            lockedRooms.put(id, lockRoom(id));
        }
        Room room = lockedRooms.get(roomId);
        Bed bed = bedDao.findByIdForUpdate(bedId).orElseThrow(() -> bedNotFound(bedId));
        if (!Boolean.TRUE.equals(room.getIsActive()) || !Boolean.TRUE.equals(bed.getIsActive())) {
            throw unprocessable("BED_INACTIVE", "Giuong " + bed.getCode() + " da ngung su dung.");
        }

        Optional<BedAssignment> mine = bedAssignmentDao.findOpenByPatientIdForUpdate(patientId);
        Bed from = null;
        if (mine.isPresent()) {
            if (mine.get().getBedId().equals(bedId)) {
                // Đã nằm đúng giường này (ví dụ tạo thêm chỉ định cho cùng đợt điều trị): không đổi gì.
                return bedAssignmentMapper.toResponse(mine.get(), bed.getCode(), room.getCode());
            }
            from = bedDao.findByIdForUpdate(mine.get().getBedId())
                    .orElseThrow(() -> bedNotFound(mine.get().getBedId()));
            if (!lockedRooms.containsKey(from.getRoomId())) {
                // Giữa lúc đọc và lúc khóa, người khác vừa chuyển giường cho bệnh nhân này.
                throw new ApiException(HttpStatus.CONFLICT, "BED_ASSIGNMENT_CONFLICT",
                        "Vi tri giuong cua benh nhan vua bi nguoi khac thay doi, hay thu lai.");
            }
        }

        if (bedAssignmentDao.findOpenByBedIdForUpdate(bedId).isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "BED_OCCUPIED",
                    "Giuong " + bed.getCode() + " dang co benh nhan khac.");
        }

        LocalDateTime now = LocalDateTime.now(clock);
        Long userId = currentUserId();
        if (mine.isPresent()) {
            // Chuyển giường: đóng đợt cũ và FLUSH trước khi thêm đợt mới, nếu không ràng buộc UNIQUE sẽ vỡ.
            BedAssignment old = mine.get();
            old.setReleasedAt(now);
            old.setReleasedBy(userId);
            bedAssignmentDao.save(old);
            from.setIsOccupied(false);
            bedDao.save(from);
            bedAssignmentDao.flush();
        }

        BedAssignment created = new BedAssignment();
        created.setBedId(bedId);
        created.setPatientId(patientId);
        created.setVisitCode(visitCode);
        created.setAssignedAt(now);
        created.setAssignedBy(userId);
        BedAssignment saved = bedAssignmentDao.save(created);
        bed.setIsOccupied(true);
        bedDao.save(bed);
        bedAssignmentDao.flush();

        lockedRooms.values().forEach(this::recomputeRoomFull);
        return bedAssignmentMapper.toResponse(saved, bed.getCode(), room.getCode());
    }

    /**
     * Tính lại cờ buồng hết chỗ từ các giường đã khóa.
     *
     * Luôn đặt lại từ số giường thật, không cộng dồn +1/-1, để cờ không bị lệch tích lũy theo thời gian.
     */
    private void recomputeRoomFull(Room room) {
        List<Bed> beds = bedDao.findByRoomIdForUpdate(room.getId());
        int active = 0;
        int occupied = 0;
        for (Bed b : beds) {
            if (Boolean.TRUE.equals(b.getIsActive())) {
                active++;
                if (Boolean.TRUE.equals(b.getIsOccupied())) {
                    occupied++;
                }
            }
        }
        room.setIsFull(RoomOccupancyRule.isFull(active, occupied));
        roomDao.save(room);
    }

    /** Khóa một buồng và đọc lại dữ liệu mới nhất; buồng không tồn tại thì trả 404. */
    private Room lockRoom(Long roomId) {
        return roomDao.findByIdForUpdate(roomId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "ROOM_NOT_FOUND",
                        "Khong tim thay buong id=" + roomId));
    }

    /** Chỉ ADMIN và CLINICIAN được xếp hoặc chuyển giường. */
    private void requireBedPermission() {
        if (!hasAnyAuthority(currentAuth(), UserRole.ADMIN.authority(), UserRole.CLINICIAN.authority())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Chi ADMIN hoac CLINICIAN duoc chon/chuyen giuong.");
        }
    }

    /** Id người đang đăng nhập; null nếu tài khoản không có trong bảng app_user. */
    private Long currentUserId() {
        return currentUser(appUserDao).map(AppUser::getId).orElse(null);
    }

    private static ApiException bedNotFound(Long bedId) {
        return new ApiException(HttpStatus.NOT_FOUND, "BED_NOT_FOUND", "Khong tim thay giuong id=" + bedId);
    }

    private static ApiException unprocessable(String code, String message) {
        return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, code, message);
    }
}
