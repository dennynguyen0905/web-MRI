package com.vrris.pacs.service.impl;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.audit.AuditContext;
import com.vrris.pacs.audit.Audited;
import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dao.ClinicalSnapshotDao;
import com.vrris.pacs.dao.DailySequenceDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.ImagingOrderDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dto.request.ImagingOrderCreateRequest;
import com.vrris.pacs.dto.request.ImagingOrderUpdateRequest;
import com.vrris.pacs.dto.response.ClinicalSnapshotResponse;
import com.vrris.pacs.dto.response.ImagingOrderPageResponse;
import com.vrris.pacs.dto.response.ImagingOrderResponse;
import com.vrris.pacs.dto.response.StudyResponse;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.enums.OrderSource;
import com.vrris.pacs.enums.PatientClass;
import com.vrris.pacs.enums.SyncStatus;
import com.vrris.pacs.enums.UserRole;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.mapper.ImagingOrderMapper;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.ClinicalSnapshot;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.rule.OrderCodeGenerator;
import com.vrris.pacs.rule.VisitCodeGenerator;
import com.vrris.pacs.service.BedAssignmentService;
import com.vrris.pacs.service.ImagingOrderService;
import com.vrris.pacs.service.StudyService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static com.vrris.pacs.service.impl.ServiceSupport.SortSpec;
import static com.vrris.pacs.service.impl.ServiceSupport.blankToNull;
import static com.vrris.pacs.service.impl.ServiceSupport.currentAuth;
import static com.vrris.pacs.service.impl.ServiceSupport.currentUsername;
import static com.vrris.pacs.service.impl.ServiceSupport.hasAuthority;
import static com.vrris.pacs.service.impl.ServiceSupport.parseSort;
import static com.vrris.pacs.service.impl.ServiceSupport.safePage;
import static com.vrris.pacs.service.impl.ServiceSupport.safePageSize;

/** Tra cứu, tạo, sửa chỉ định chụp và đọc dữ liệu lâm sàng kèm theo. */
@Service
public class ImagingOrderServiceImpl implements ImagingOrderService {

    private static final Map<String, String> SORTABLE_FIELDS = Map.of(
            "order_code", "orderCode",
            "ordered_at", "orderedAt",
            "created_at", "createdAt"
    );

    private final ImagingOrderDao imagingOrderDao;
    private final PatientDao patientDao;
    private final DepartmentDao departmentDao;
    private final ImagingOrderMapper imagingOrderMapper;
    private final StudyService studyService;
    private final ClinicalSnapshotDao clinicalSnapshotDao;
    private final AppUserDao appUserDao;
    private final ObjectMapper objectMapper;
    private final DailySequenceDao dailySequenceDao;
    private final BedAssignmentService bedAssignmentService;
    private final Clock clock;

    /** Khởi tạo với các DAO, mapper và service liên quan đến chỉ định chụp. */
    public ImagingOrderServiceImpl(ImagingOrderDao imagingOrderDao, PatientDao patientDao,
                                    DepartmentDao departmentDao, ImagingOrderMapper imagingOrderMapper,
                                    StudyService studyService, ClinicalSnapshotDao clinicalSnapshotDao,
                                    AppUserDao appUserDao, ObjectMapper objectMapper,
                                    DailySequenceDao dailySequenceDao,
                                    BedAssignmentService bedAssignmentService, Clock clock) {
        this.imagingOrderDao = imagingOrderDao;
        this.patientDao = patientDao;
        this.departmentDao = departmentDao;
        this.imagingOrderMapper = imagingOrderMapper;
        this.studyService = studyService;
        this.clinicalSnapshotDao = clinicalSnapshotDao;
        this.appUserDao = appUserDao;
        this.objectMapper = objectMapper;
        this.dailySequenceDao = dailySequenceDao;
        this.bedAssignmentService = bedAssignmentService;
        this.clock = clock;
    }

    /** Tra cứu chỉ định theo bệnh nhân, mã phiếu, mã lần khám; có phân trang và sắp xếp. */
    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.IMAGING_ORDER)
    public ImagingOrderPageResponse search(Long patientId, String orderCode, String visitCode,
                                            Integer page, Integer pageSize, String sort) {
        int resolvedPage = safePage(page);
        int resolvedPageSize = safePageSize(pageSize);
        SortSpec sortSpec = parseSort(sort, SORTABLE_FIELDS, "orderedAt", false);

        ImagingOrderDao.SearchCriteria criteria = new ImagingOrderDao.SearchCriteria(
                patientId, blankToNull(orderCode), blankToNull(visitCode),
                resolvedPage, resolvedPageSize, sortSpec.field(), sortSpec.ascending());
        ImagingOrderDao.SearchResult result = imagingOrderDao.search(criteria);

        List<ImagingOrderResponse> items = result.items().stream().map(this::toResponseWithStudies).toList();
        return new ImagingOrderPageResponse(resolvedPage, resolvedPageSize, result.total(), items);
    }

    /** Chi tiết một chỉ định, kèm danh sách ca chụp con. */
    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.IMAGING_ORDER)
    public ImagingOrderResponse getById(Long id) {
        ImagingOrder order = findOrThrow(id);
        // Khai báo rõ patient_id cho audit, không để aspect tự suy ra.
        AuditContext.recordPatientId(order.getPatientId());
        return toResponseWithStudies(order);
    }

    /**
     * Tạo chỉ định mới cùng các ca chụp con, trong một giao dịch.
     *
     * order_code được cấp nguyên tử. Nếu chỉ định có chọn buồng và giường thì xếp bệnh nhân vào giường
     * trước khi lưu, nên chỉ định và vị trí giường không bao giờ lệch nhau.
     */
    @Override
    @Transactional
    @Audited(action = AuditAction.CREATE, entityType = AuditEntityType.IMAGING_ORDER)
    public ImagingOrderResponse create(ImagingOrderCreateRequest request) {
        if (patientDao.findById(request.patientId()).isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "IMAGING_ORDER_PATIENT_NOT_FOUND",
                    "Khong tim thay benh nhan id=" + request.patientId());
        }
        validateDepartment(request.orderingDepartmentId());
        AuditContext.recordPatientId(request.patientId());

        LocalDateTime now = LocalDateTime.now(clock);

        // Mã LSVV do hệ thống cấp, không để bác sĩ gõ (cùng lý do với patient_code).
        String visitCode = resolveVisitCode(request.patientId(), request.visitCode(), now.toLocalDate());

        // Buồng và giường phải nằm trong danh mục: kiểm đúng quy tắc đặt tên, thuộc khoa chỉ định,
        // rồi xếp bệnh nhân vào giường. Bỏ trống cả hai thì không đụng tới bed_assignment.
        String room = blankToNull(request.room());
        String bed = blankToNull(request.bed());
        if (room != null || bed != null) {
            bedAssignmentService.placePatientForOrder(request.patientId(), visitCode,
                    request.orderingDepartmentId(), request.patientClass(), room, bed);
        }

        ImagingOrder entity = imagingOrderMapper.toEntity(request);
        entity.setRoom(room);
        entity.setBed(bed);
        entity.setVisitCode(visitCode);
        entity.setOrderCode(nextOrderCode(now.toLocalDate()));
        entity.setSource(OrderSource.MANUAL);
        entity.setSyncStatus(SyncStatus.NOT_SYNCED);
        entity.setOrderedAt(request.orderedAt() != null ? request.orderedAt() : now);

        ImagingOrder saved = imagingOrderDao.save(entity);
        List<StudyResponse> studies = request.studies().stream()
                .map(studyRequest -> studyService.addToOrder(saved.getId(), studyRequest))
                .toList();
        return imagingOrderMapper.toResponse(saved, studies);
    }

    /** Sửa chỉ định: khoa chỉ định, bác sĩ, chẩn đoán lâm sàng, buồng/giường, loại bệnh nhân. */
    @Override
    @Transactional
    @Audited(action = AuditAction.UPDATE, entityType = AuditEntityType.IMAGING_ORDER)
    public ImagingOrderResponse update(Long id, ImagingOrderUpdateRequest request) {
        ImagingOrder order = findOrThrow(id);
        AuditContext.recordPatientId(order.getPatientId());
        if (request.orderingDepartmentId() != null) {
            validateDepartment(request.orderingDepartmentId());
        }

        // PATCH bỏ qua trường null nên không xóa được buồng/giường bằng cách gửi null (muốn trả giường
        // mà vẫn nội trú dùng POST /beds/{id}/release). Gửi giường mới = chuyển giường; chỉ gửi giường
        // (không gửi buồng) nghĩa là đổi giường trong buồng hiện tại. Chuyển sang NGOẠI TRÚ thì giường
        // được trả và buồng/giường trên chỉ định bị xóa (xem bên dưới).
        String newRoom = blankToNull(request.room());
        String newBed = blankToNull(request.bed());
        if (newRoom != null || newBed != null) {
            bedAssignmentService.placePatientForOrder(order.getPatientId(),
                    request.visitCode() != null ? request.visitCode() : order.getVisitCode(),
                    request.orderingDepartmentId() != null ? request.orderingDepartmentId() : order.getOrderingDepartmentId(),
                    request.patientClass() != null ? request.patientClass() : order.getPatientClass(),
                    newRoom != null ? newRoom : order.getRoom(), newBed);
        }
        ImagingOrderUpdateRequest normalized = new ImagingOrderUpdateRequest(
                request.visitCode(), request.orderingDepartmentId(), request.orderingDoctorName(),
                request.patientClass(), newRoom, newBed, request.clinicalDiagnosis());

        // Nội trú -> ngoại trú: ngoại trú không có giường nên trả giường (chỉ khi bệnh nhân đang nằm đúng
        // giường ghi trên chỉ định này) rồi xóa buồng/giường khỏi chỉ định. Gửi kèm buồng/giường cùng lúc
        // đã bị placePatientForOrder chặn 422 ở trên.
        boolean toOutpatient = request.patientClass() == PatientClass.OUTPATIENT
                && (order.getRoom() != null || order.getBed() != null);
        if (toOutpatient) {
            bedAssignmentService.releaseIfPatientAt(order.getPatientId(), order.getBed());
        }

        imagingOrderMapper.updateEntityFromRequest(normalized, order);
        if (toOutpatient) {
            order.setRoom(null);
            order.setBed(null);
        }
        return toResponseWithStudies(imagingOrderDao.save(order));
    }

    /** Dữ liệu lâm sàng của một chỉ định; chặn CLINICIAN xem chỉ định không phải do mình chỉ định. */
    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.CLINICAL_SNAPSHOT, entityIdArg = 0)
    public ClinicalSnapshotResponse getClinicalSnapshot(Long orderId) {
        ImagingOrder order = findOrThrow(orderId);
        // Đọc thông tin lâm sàng của bệnh nhân, nên audit_log.patient_id bắt buộc phải có.
        AuditContext.recordPatientId(order.getPatientId());
        enforceClinicianScope(order);

        ClinicalSnapshot snapshot = clinicalSnapshotDao.findByOrderId(orderId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "CLINICAL_SNAPSHOT_NOT_FOUND",
                        "Chi dinh id=" + orderId + " chua co du lieu lam sang."));

        return new ClinicalSnapshotResponse(
                snapshot.getOrderId(), snapshot.getSource(), snapshot.getFetchedAt(), readPayload(snapshot),
                snapshot.getVersionNo(), snapshot.getUpdatedAt(), snapshot.getUpdatedBy());
    }

    /** Kiểm khoa chỉ định có tồn tại; không có thì trả 422. */
    private void validateDepartment(Long departmentId) {
        if (departmentDao.findById(departmentId).isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "IMAGING_ORDER_DEPARTMENT_NOT_FOUND",
                    "Khong tim thay khoa id=" + departmentId);
        }
    }

    /** Nếu người gọi là CLINICIAN thì chỉ cho xem chỉ định do chính họ chỉ định, không khớp thì 403. */
    private void enforceClinicianScope(ImagingOrder order) {
        if (!hasAuthority(currentAuth(), UserRole.CLINICIAN.authority())) {
            return;
        }
        String fullName = appUserDao.findByUsername(currentUsername()).map(AppUser::getFullName).orElse(null);
        if (fullName == null || !fullName.equals(order.getOrderingDoctorName())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Chi dinh id=" + order.getId() + " khong thuoc pham vi cua CLINICIAN dang dang nhap.");
        }
    }

    /** Parse payload JSON của dữ liệu lâm sàng; dữ liệu lưu không phải JSON hợp lệ thì trả 500. */
    private JsonNode readPayload(ClinicalSnapshot snapshot) {
        try {
            return objectMapper.readTree(snapshot.getPayload());
        } catch (JsonProcessingException e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR",
                    "clinical_snapshot cua chi dinh id=" + snapshot.getOrderId() + " khong phai JSON hop le.");
        }
    }

    /** Tìm chỉ định theo id; không có thì trả 404. */
    private ImagingOrder findOrThrow(Long id) {
        return imagingOrderDao.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "IMAGING_ORDER_NOT_FOUND",
                        "Khong tim thay chi dinh id=" + id));
    }

    /** Map chỉ định sang DTO kèm danh sách ca chụp con. */
    private ImagingOrderResponse toResponseWithStudies(ImagingOrder order) {
        return imagingOrderMapper.toResponse(order, studyService.listByOrderId(order.getId()));
    }

    /**
     * Mã LSVV dùng cho một chỉ định mới. Thứ tự ưu tiên:
     *
     * <ol>
     *   <li>mã client gửi lên — luồng HIS, hoặc khi thêm chỉ định vào đúng lần khám đang mở;</li>
     *   <li>mã của lần khám gần nhất TRONG NGÀY của chính bệnh nhân đó — thêm chỉ định cho bệnh
     *       nhân đã vào viện hôm nay thì gom vào cùng một lần khám, không sinh mã mới;</li>
     *   <li>cấp mã mới theo thứ tự trong ngày.</li>
     * </ol>
     */
    private String resolveVisitCode(Long patientId, String requested, LocalDate date) {
        String trimmed = blankToNull(requested);
        if (trimmed != null) {
            return trimmed;
        }
        return imagingOrderDao.findLatestVisitCodeOfPatientOn(patientId, date)
                .orElseGet(() -> nextVisitCode(date));
    }

    /**
     * Cấp visit_code kế tiếp của ngày.
     *
     * Cùng cách làm với order_code và patient_code: số thứ tự lấy nguyên tử từ bảng daily_sequence,
     * bỏ qua mã đã bị dùng (dữ liệu seed hoặc mã nhập tay từ HIS) để không gộp nhầm hai lần khám vào
     * một mã (cột visit_code không có ràng buộc UNIQUE). Hết số trong ngày thì trả 409.
     */
    private String nextVisitCode(LocalDate date) {
        String key = VisitCodeGenerator.sequenceKey(date);
        while (true) {
            int sequence = dailySequenceDao.next(key);
            if (sequence > VisitCodeGenerator.MAX_SEQUENCE_PER_DAY) {
                throw new ApiException(HttpStatus.CONFLICT, "VISIT_CODE_SEQUENCE_EXHAUSTED",
                        "Da het so ma LSVV trong ngay " + date
                                + " (toi da " + VisitCodeGenerator.MAX_SEQUENCE_PER_DAY + ")");
            }
            String candidate = VisitCodeGenerator.format(date, sequence);
            if (imagingOrderDao.findByVisitCode(candidate).isEmpty()) {
                return candidate;
            }
        }
    }

    /**
     * Cấp order_code kế tiếp của ngày.
     *
     * Bỏ qua số đã bị dùng thay vì để ràng buộc UNIQUE vỡ thành lỗi 500. Hết số trong ngày thì trả 409.
     */
    private String nextOrderCode(LocalDate date) {
        String key = OrderCodeGenerator.sequenceKey(date);
        while (true) {
            int sequence = dailySequenceDao.next(key);
            if (sequence > OrderCodeGenerator.MAX_SEQUENCE_PER_DAY) {
                throw new ApiException(HttpStatus.CONFLICT, "ORDER_CODE_SEQUENCE_EXHAUSTED",
                        "Da het so phieu chi dinh trong ngay " + date
                                + " (toi da " + OrderCodeGenerator.MAX_SEQUENCE_PER_DAY + ")");
            }
            String candidate = OrderCodeGenerator.format(date, sequence);
            if (imagingOrderDao.findByOrderCode(candidate).isEmpty()) {
                return candidate;
            }
        }
    }
}
