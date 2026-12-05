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

    // Khởi tạo service với các DAO/mapper/service liên quan đến chỉ định chụp.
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

    // Tra cứu danh sách chỉ định chụp theo bệnh nhân/mã phiếu/mã LSVV, có phân trang và sắp xếp.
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

    // Lấy chi tiết một chỉ định chụp theo id, kèm danh sách ca chụp con.
    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.IMAGING_ORDER)
    public ImagingOrderResponse getById(Long id) {
        ImagingOrder order = findOrThrow(id);
        // audit_log.patient_id: khai bao ro, khong de AuditLogAspect suy ra tu DTO tra ve.
        AuditContext.recordPatientId(order.getPatientId());
        return toResponseWithStudies(order);
    }

    // Tạo chỉ định chụp mới (sinh order_code nguyên tử qua daily_sequence), đồng thời tạo các ca chụp con kèm theo.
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

        // Buồng/giường phải nằm trong danh mục (doc/17): kiểm đúng quy tắc đặt tên, thuộc khoa chỉ định,
        // rồi xếp bệnh nhân vào giường. Bỏ trống cả hai thì không đụng tới bed_assignment.
        String room = blankToNull(request.room());
        String bed = blankToNull(request.bed());
        if (room != null || bed != null) {
            bedAssignmentService.placePatientForOrder(request.patientId(), request.visitCode(),
                    request.orderingDepartmentId(), request.patientClass(), room, bed);
        }

        LocalDateTime now = LocalDateTime.now(clock);

        ImagingOrder entity = imagingOrderMapper.toEntity(request);
        entity.setRoom(room);
        entity.setBed(bed);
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

    // Cập nhật thông tin chỉ định chụp (khoa chỉ định, bác sĩ, chẩn đoán lâm sàng...).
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
        // được trả và buồng/giường trên chỉ định bị xóa (xem bên dưới, doc/17 mục 4.1).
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

    // Lấy dữ liệu lâm sàng (clinical_snapshot) của một chỉ định chụp; chặn CLINICIAN xem chỉ định không phải của mình.
    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.CLINICAL_SNAPSHOT, entityIdArg = 0)
    public ClinicalSnapshotResponse getClinicalSnapshot(Long orderId) {
        ImagingOrder order = findOrThrow(orderId);
        // Doc thong tin lam sang cua benh nhan -> audit_log.patient_id phai co (nguyen tac bat bien).
        AuditContext.recordPatientId(order.getPatientId());
        enforceClinicianScope(order);

        ClinicalSnapshot snapshot = clinicalSnapshotDao.findByOrderId(orderId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "CLINICAL_SNAPSHOT_NOT_FOUND",
                        "Chi dinh id=" + orderId + " chua co du lieu lam sang."));

        return new ClinicalSnapshotResponse(
                snapshot.getOrderId(), snapshot.getSource(), snapshot.getFetchedAt(), readPayload(snapshot));
    }

    // Kiểm tra khoa chỉ định có tồn tại không, báo lỗi 422 nếu không tìm thấy.
    private void validateDepartment(Long departmentId) {
        if (departmentDao.findById(departmentId).isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "IMAGING_ORDER_DEPARTMENT_NOT_FOUND",
                    "Khong tim thay khoa id=" + departmentId);
        }
    }

    // Nếu người gọi là CLINICIAN thì chỉ cho xem chỉ định do chính bác sĩ đó chỉ định, báo lỗi 403 nếu không khớp.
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

    // Parse payload JSON của clinical_snapshot, báo lỗi 500 nếu dữ liệu lưu không phải JSON hợp lệ.
    private JsonNode readPayload(ClinicalSnapshot snapshot) {
        try {
            return objectMapper.readTree(snapshot.getPayload());
        } catch (JsonProcessingException e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR",
                    "clinical_snapshot cua chi dinh id=" + snapshot.getOrderId() + " khong phai JSON hop le.");
        }
    }

    // Tìm chỉ định chụp theo id, báo lỗi 404 nếu không tồn tại.
    private ImagingOrder findOrThrow(Long id) {
        return imagingOrderDao.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "IMAGING_ORDER_NOT_FOUND",
                        "Khong tim thay chi dinh id=" + id));
    }

    // Chuyển chỉ định chụp sang DTO kèm danh sách ca chụp con lấy từ StudyService.
    private ImagingOrderResponse toResponseWithStudies(ImagingOrder order) {
        return imagingOrderMapper.toResponse(order, studyService.listByOrderId(order.getId()));
    }

    /**
     * Cap order_code nguyen tu qua bang daily_sequence (V9); bo qua so da bi dung (du lieu tao sau
     * khi migration khoi tao sequence) thay vi de UNIQUE uk_imaging_order_code vo -> 500.
     */
    // Cấp order_code kế tiếp theo ngày, bỏ qua số đã bị dùng trước đó để tránh vi phạm UNIQUE.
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
