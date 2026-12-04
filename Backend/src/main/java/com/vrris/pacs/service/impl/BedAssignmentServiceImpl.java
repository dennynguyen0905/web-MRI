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
 * Nghiep vu xep / chuyen / tra giuong (doc/17-quan-ly-buong-giuong.md muc 4).
 *
 * <p><b>Khoa va thu tu khoa.</b> Moi thao tac doi chu giuong deu: (1) tra room_id cua cac giuong lien
 * quan bang truy van vo huong, (2) khoa cac BUONG theo id tang dan (khong deadlock), (3) doc lai giuong
 * va dot nam bang truy van co khoa (du lieu moi nhat, khong phu thuoc snapshot REPEATABLE READ), (4) sua,
 * (5) tinh lai room.is_full. Khoa o muc buong nen hai bac si cung chon giuong trong cuoi cua mot buong
 * se xep hang, nguoi den sau nhan 409 BED_OCCUPIED. UNIQUE open_bed_id / open_patient_id o database la
 * lop chan cuoi neu co duong ghi nao quen khoa.
 *
 * <p>Cac co bed.is_occupied / room.is_full chi la ban luu nhanh, luon duoc dat lai trong CUNG giao dich
 * voi bed_assignment. Audit ghi bang AOP (@Audited), khong ghi tay.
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

    // Khoi tao service voi cac DAO/mapper lien quan den buong, giuong va dot nam.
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

    // Xep benh nhan vao giuong (hoac chuyen giuong neu dang nam giuong khac); 409 khi giuong co nguoi khac.
    @Override
    @Transactional
    @Audited(action = AuditAction.CREATE, entityType = AuditEntityType.BED_ASSIGNMENT)
    public BedAssignmentResponse assign(Long bedId, BedAssignRequest request) {
        if (patientDao.findById(request.patientId()).isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "BED_ASSIGNMENT_PATIENT_NOT_FOUND",
                    "Khong tim thay benh nhan id=" + request.patientId());
        }
        // audit_log.patient_id: khai bao ro, khong de AuditLogAspect suy ra tu DTO tra ve.
        AuditContext.recordPatientId(request.patientId());
        return placeInBed(request.patientId(), blankToNull(request.visitCode()), bedId);
    }

    // Tra giuong: dong dot nam dang mo, dat lai co giuong trong va tinh lai co buong het cho.
    @Override
    @Transactional
    @Audited(action = AuditAction.UPDATE, entityType = AuditEntityType.BED_ASSIGNMENT)
    public BedAssignmentResponse release(Long bedId) {
        BedAssignmentResponse released = doRelease(bedId);
        AuditContext.recordPatientId(released.patientId());
        return released;
    }

    // Tra giuong cho benh nhan khi chi dinh chuyen sang ngoai tru, chi khi ho dang nam dung giuong do.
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
                // Nguoi khac vua tra giuong giua luc doc va luc khoa: muc tieu da dat, khong phai loi.
                return Optional.empty();
            }
            throw e;
        }
    }

    // Loi chung cua tra giuong: khoa buong -> khoa giuong/dot nam -> dong dot -> tinh lai co.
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

    // Kiem tra cap (buong, giuong) cua chi dinh roi xep / chuyen benh nhan noi tru vao giuong do.
    @Override
    @Transactional
    @Audited(action = AuditAction.UPDATE, entityType = AuditEntityType.BED_ASSIGNMENT, patientIdArg = 0)
    public BedAssignmentResponse placePatientForOrder(Long patientId, String visitCode, Long orderingDepartmentId,
                                                      PatientClass patientClass, String roomCode, String bedCode) {
        // Thu tu kiem: vai tro (403) -> dinh dang/nghiep vu (422) -> tranh chap (409), theo doc/06 muc 4.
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

    /**
     * Loi chung cua xep va chuyen giuong. Xem javadoc lop ve thu tu khoa.
     */
    private BedAssignmentResponse placeInBed(Long patientId, String visitCode, Long bedId) {
        Long roomId = bedDao.findRoomIdByBedId(bedId).orElseThrow(() -> bedNotFound(bedId));
        Optional<Long> currentRoomId = bedAssignmentDao.findOpenBedIdByPatientId(patientId)
                .flatMap(bedDao::findRoomIdByBedId);

        // Khoa theo id tang dan (TreeSet) de hai chuyen giuong cheo nhau khong deadlock.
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
                // Da nam dung giuong nay (vi du tao them chi dinh moi cho cung dot dieu tri): khong doi gi.
                return bedAssignmentMapper.toResponse(mine.get(), bed.getCode(), room.getCode());
            }
            from = bedDao.findByIdForUpdate(mine.get().getBedId())
                    .orElseThrow(() -> bedNotFound(mine.get().getBedId()));
            if (!lockedRooms.containsKey(from.getRoomId())) {
                // Giua luc doc va luc khoa, nguoi khac vua chuyen giuong cho benh nhan nay.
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
            // Chuyen giuong: dong dot cu va FLUSH truoc khi them dot moi (xem BedAssignmentDao.flush).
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
     * Tinh lai room.is_full tu cac giuong (da khoa) bang rule.RoomOccupancyRule - ban luu nhanh luon
     * duoc dat lai tu so giuong that, khong cong don +1/-1 de khong bi lech theo thoi gian.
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

    // Khoa mot buong (doc lai du lieu moi nhat); 404 khi buong khong ton tai.
    private Room lockRoom(Long roomId) {
        return roomDao.findByIdForUpdate(roomId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "ROOM_NOT_FOUND",
                        "Khong tim thay buong id=" + roomId));
    }

    // Chi ADMIN va CLINICIAN duoc xep/chuyen giuong (quyen bed.assign, doc/06-rbac-matrix.md).
    private void requireBedPermission() {
        if (!hasAnyAuthority(currentAuth(), UserRole.ADMIN.authority(), UserRole.CLINICIAN.authority())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Chi ADMIN hoac CLINICIAN duoc chon/chuyen giuong.");
        }
    }

    // id nguoi dung dang dang nhap; null khi tai khoan khong co trong bang app_user (vi du token thu nghiem).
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
