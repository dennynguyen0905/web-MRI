package com.vrris.pacs.service.impl;

import com.vrris.pacs.audit.AuditContext;
import com.vrris.pacs.audit.Audited;
import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dao.DailySequenceDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.DeviceDao;
import com.vrris.pacs.dao.ImagingOrderDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dao.ReportDao;
import com.vrris.pacs.dao.ServiceItemDao;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.dao.StudyLookupDao;
import com.vrris.pacs.dto.request.StudyCreateRequest;
import com.vrris.pacs.dto.request.StudyUpdateRequest;
import com.vrris.pacs.dto.request.WorklistFilterRequest;
import com.vrris.pacs.dto.response.StatusCountsResponse;
import com.vrris.pacs.dto.response.StudyDetailResponse;
import com.vrris.pacs.dto.response.StudyPageResponse;
import com.vrris.pacs.dto.response.StudyResponse;
import com.vrris.pacs.dto.response.UserRef;
import com.vrris.pacs.dto.response.ViewerLinkResponse;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.enums.UserRole;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.mapper.DepartmentMapper;
import com.vrris.pacs.mapper.DeviceMapper;
import com.vrris.pacs.mapper.ImagingOrderMapper;
import com.vrris.pacs.mapper.PatientMapper;
import com.vrris.pacs.mapper.ReportMapper;
import com.vrris.pacs.mapper.ServiceItemMapper;
import com.vrris.pacs.mapper.StudyMapper;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Device;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Report;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.model.Study;
import com.vrris.pacs.rule.AccessionNumberGenerator;
import com.vrris.pacs.service.StudyService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Stream;

import static com.vrris.pacs.service.impl.ServiceSupport.SortSpec;
import static com.vrris.pacs.service.impl.ServiceSupport.currentAuth;
import static com.vrris.pacs.service.impl.ServiceSupport.parseSort;
import static com.vrris.pacs.service.impl.ServiceSupport.safePage;
import static com.vrris.pacs.service.impl.ServiceSupport.safePageSize;
import static com.vrris.pacs.service.impl.ServiceSupport.toPatientResponseWithAge;
import static com.vrris.pacs.service.impl.StudyServiceSupport.byId;
import static com.vrris.pacs.service.impl.StudyServiceSupport.collectIds;
import static com.vrris.pacs.service.impl.StudyServiceSupport.findOrderOrThrow;
import static com.vrris.pacs.service.impl.StudyServiceSupport.findStudyOrThrow;
import static com.vrris.pacs.service.impl.StudyServiceSupport.hasAnyRole;
import static com.vrris.pacs.service.impl.StudyServiceSupport.parseStoredStatus;
import static com.vrris.pacs.service.impl.StudyServiceSupport.resolvePatientId;

/**
 * Worklist, chi tiết ca chụp, tạo và sửa ca, deep-link xem ảnh.
 *
 * Chuyển trạng thái nằm ở StudyTransitionServiceImpl, xuất CSV ở StudyExportServiceImpl.
 */
@Service
public class StudyServiceImpl implements StudyService {

    static final Map<String, String> SORTABLE_FIELDS = Map.ofEntries(
            Map.entry("scheduled_at", "scheduledAt"),
            Map.entry("status", "status"),
            Map.entry("created_at", "createdAt"),
            Map.entry("completed_at", "completedAt"),
            Map.entry("patient_code", "patientCode"),
            Map.entry("full_name", "fullName"),
            Map.entry("order_code", "orderCode"),
            Map.entry("ordered_at", "orderedAt")
    );
    /** Trạng thái không cho sửa. Danh sách này CHƯA được nhóm chốt; tạm chặn hai trạng thái cuối. */
    private static final Set<StudyStatus> NON_EDITABLE_STATUSES = Set.of(StudyStatus.APPROVED, StudyStatus.CANCELLED);
    private static final String DEFAULT_OHIF_BASE_URL = "http://127.0.0.1:8899";

    private final StudyDao studyDao;
    private final ImagingOrderDao imagingOrderDao;
    private final ServiceItemDao serviceItemDao;
    private final DeviceDao deviceDao;
    private final DepartmentDao departmentDao;
    private final PatientDao patientDao;
    private final ReportDao reportDao;
    private final AppUserDao appUserDao;
    private final DailySequenceDao dailySequenceDao;
    private final StudyLookupDao studyLookupDao;
    private final StudyMapper studyMapper;
    private final ImagingOrderMapper imagingOrderMapper;
    private final ServiceItemMapper serviceItemMapper;
    private final DeviceMapper deviceMapper;
    private final DepartmentMapper departmentMapper;
    private final PatientMapper patientMapper;
    private final ReportMapper reportMapper;

    @Value("${app.ohif.base-url:" + DEFAULT_OHIF_BASE_URL + "}")
    private String ohifBaseUrl = DEFAULT_OHIF_BASE_URL;

    /** Phần đường dẫn nối sau base URL; mặc định của NeuroView. OHIF chuẩn dùng "/viewer?StudyInstanceUIDs=". */
    @Value("${app.ohif.viewer-path:/mo-ca?uid=}")
    private String ohifViewerPath = "/mo-ca?uid=";
    private final Clock clock;

    /** Khởi tạo với các DAO và mapper cần cho worklist, chi tiết ca, tạo/sửa ca và deep-link. */
    public StudyServiceImpl(StudyDao studyDao, ImagingOrderDao imagingOrderDao, ServiceItemDao serviceItemDao,
                            DeviceDao deviceDao, DepartmentDao departmentDao, PatientDao patientDao,
                            ReportDao reportDao, AppUserDao appUserDao, DailySequenceDao dailySequenceDao,
                            StudyLookupDao studyLookupDao, StudyMapper studyMapper,
                            ImagingOrderMapper imagingOrderMapper, ServiceItemMapper serviceItemMapper,
                            DeviceMapper deviceMapper, DepartmentMapper departmentMapper,
                            PatientMapper patientMapper, ReportMapper reportMapper, Clock clock) {
        this.studyDao = studyDao;
        this.imagingOrderDao = imagingOrderDao;
        this.serviceItemDao = serviceItemDao;
        this.deviceDao = deviceDao;
        this.departmentDao = departmentDao;
        this.patientDao = patientDao;
        this.reportDao = reportDao;
        this.appUserDao = appUserDao;
        this.dailySequenceDao = dailySequenceDao;
        this.studyLookupDao = studyLookupDao;
        this.studyMapper = studyMapper;
        this.imagingOrderMapper = imagingOrderMapper;
        this.serviceItemMapper = serviceItemMapper;
        this.deviceMapper = deviceMapper;
        this.departmentMapper = departmentMapper;
        this.patientMapper = patientMapper;
        this.reportMapper = reportMapper;
        this.clock = clock;
    }

    /** Worklist ca chụp theo bộ lọc, có phân trang và sắp xếp. */
    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.STUDY)
    public StudyPageResponse search(WorklistFilterRequest filter, Integer page, Integer pageSize, String sort) {
        int resolvedPage = safePage(page);
        int resolvedPageSize = safePageSize(pageSize);
        SortSpec sortSpec = parseSort(sort, SORTABLE_FIELDS, "scheduledAt", true);

        List<StudyStatus> statuses = WorklistFilterSupport.resolveStatuses(filter);
        if (statuses != null && statuses.isEmpty()) {
            // Tab và status giao nhau rỗng (ví dụ tab=PENDING với status=READ): không ca nào khớp.
            return new StudyPageResponse(resolvedPage, resolvedPageSize, 0, List.of());
        }

        StudyDao.SearchCriteria criteria = new StudyDao.SearchCriteria(
                toFilterCriteria(filter), statuses,
                resolvedPage, resolvedPageSize, sortSpec.field(), sortSpec.ascending());

        StudyDao.SearchResult result = studyDao.search(criteria);
        List<StudyResponse> items = enrichWorklistItems(result.items());
        return new StudyPageResponse(resolvedPage, resolvedPageSize, result.total(), items);
    }

    /** Đếm số ca theo từng trạng thái, dùng cùng bộ lọc với worklist nhưng bỏ qua tab và status. */
    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.STUDY)
    public StatusCountsResponse getStatusCounts(WorklistFilterRequest filter) {
        Map<StudyStatus, Long> countsByStatus = studyDao.countByStatus(toFilterCriteria(filter));
        Map<String, Long> byStatus = new LinkedHashMap<>();
        for (StudyStatus s : StudyStatus.values()) {
            byStatus.put(s.name(), countsByStatus.getOrDefault(s, 0L));
        }
        long total = countsByStatus.values().stream().mapToLong(Long::longValue).sum();
        return new StatusCountsResponse(total, byStatus);
    }

    /** Chi tiết một ca chụp, ghép thêm bệnh nhân, chỉ định, dịch vụ, máy chụp và báo cáo hiện hành. */
    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.STUDY, entityIdArg = 0)
    public StudyDetailResponse getDetailById(Long id) {
        Study study = findStudyOrThrow(studyDao, id);
        ImagingOrder order = findOrderOrThrow(imagingOrderDao, study.getOrderId());
        Patient patient = patientDao.findById(order.getPatientId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "PATIENT_NOT_FOUND",
                        "Khong tim thay benh nhan id=" + order.getPatientId()));
        // Đọc chi tiết ca cũng là đọc dữ liệu bệnh nhân, nên audit_log.patient_id bắt buộc phải có.
        AuditContext.recordPatientId(patient.getId());
        ServiceItem serviceItem = serviceItemDao.findById(study.getServiceItemId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "SERVICE_ITEM_NOT_FOUND",
                        "Khong tim thay dich vu id=" + study.getServiceItemId()));
        Device device = study.getDeviceId() == null ? null : deviceDao.findById(study.getDeviceId()).orElse(null);
        Department department = order.getOrderingDepartmentId() == null ? null
                : departmentDao.findById(order.getOrderingDepartmentId()).orElse(null);
        Report currentReport = reportDao.findCurrentByStudyId(id).orElse(null);

        StudyResponse base = studyMapper.toResponse(study);
        return new StudyDetailResponse(
                base.id(), base.accessionNumber(), base.orderId(), base.serviceItemId(),
                base.deviceId(), base.status(), base.studyInstanceUid(), base.scheduledAt(), base.startedAt(),
                base.completedAt(), base.dueAt(), base.performedByUserId(), base.readingUserId(),
                base.approvingUserId(), base.createdAt(), base.updatedAt(),
                toPatientResponseWithAge(patient, patientMapper, LocalDate.now(clock)),
                imagingOrderMapper.toResponse(order, listByOrderId(order.getId())),
                serviceItemMapper.toResponse(serviceItem),
                device == null ? null : deviceMapper.toResponse(device),
                currentReport == null ? null : reportMapper.toResponse(currentReport),
                department == null ? null : departmentMapper.toResponse(department),
                toUserRef(study.getPerformedByUserId()),
                toUserRef(study.getReadingUserId()),
                toUserRef(study.getApprovingUserId()));
    }

    /** Dựng deep-link mở ảnh trên OHIF Viewer; ca chưa có ảnh trong PACS thì trả 422. */
    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.VIEW_IMAGE, entityType = AuditEntityType.STUDY, entityIdArg = 0)
    public ViewerLinkResponse getViewerLink(Long id) {
        Study study = findStudyOrThrow(studyDao, id);
        if (study.getStudyInstanceUid() == null || study.getStudyInstanceUid().isBlank()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "STUDY_NO_DICOM_IMAGE",
                    "Ca chụp chưa có ảnh trong PACS (study_instance_uid is null)");
        }
        ImagingOrder order = findOrderOrThrow(imagingOrderDao, study.getOrderId());
        // Mở ảnh cũng là xem dữ liệu bệnh nhân, nên audit_log.patient_id bắt buộc phải có.
        AuditContext.recordPatientId(order.getPatientId());
        String base = (ohifBaseUrl != null && !ohifBaseUrl.isBlank()) ? ohifBaseUrl.trim() : DEFAULT_OHIF_BASE_URL;
        if (base.endsWith("/")) {
            base = base.substring(0, base.length() - 1);
        }
        String viewerPath = ohifViewerPath == null || ohifViewerPath.isBlank() ? "/mo-ca?uid=" : ohifViewerPath.trim();
        return new ViewerLinkResponse(
                study.getId(), order.getPatientId(), study.getStudyInstanceUid(),
                base + viewerPath + URLEncoder.encode(study.getStudyInstanceUid(), StandardCharsets.UTF_8));
    }

    /** Các ca chụp của một chỉ định. Dùng nội bộ, không ghi audit riêng để không nhân đôi dòng log. */
    @Override
    @Transactional(readOnly = true)
    public List<StudyResponse> listByOrderId(Long orderId) {
        return studyDao.findByOrderId(orderId).stream().map(studyMapper::toResponse).toList();
    }

    /** Tạo ca chụp mới trong một chỉ định; accession_number được cấp nguyên tử. */
    @Override
    @Transactional
    @Audited(action = AuditAction.CREATE, entityType = AuditEntityType.STUDY)
    public StudyResponse addToOrder(Long orderId, StudyCreateRequest request) {
        findOrderOrThrow(imagingOrderDao, orderId);
        validateServiceItemAndDevice(request.serviceItemId(), request.deviceId());

        Study entity = studyMapper.toEntity(request);
        entity.setOrderId(orderId);
        entity.setAccessionNumber(nextAccessionNumber(LocalDate.now(clock)));
        entity.setStatus(StudyStatus.SCHEDULED);

        return studyMapper.toResponse(studyDao.save(entity));
    }

    /**
     * Sửa ca chụp: dịch vụ, máy, mốc thời gian, study_instance_uid. Trường null được bỏ qua.
     *
     * Chặn sửa ca ở trạng thái đã khóa (APPROVED, CANCELLED), chặn vai trò không được phép đặt
     * study_instance_uid, và chặn gán một study_instance_uid đã thuộc ca khác.
     */
    @Override
    @Transactional
    @Audited(action = AuditAction.UPDATE, entityType = AuditEntityType.STUDY, entityIdArg = 0)
    public StudyResponse update(Long id, StudyUpdateRequest request) {
        Study study = findStudyOrThrow(studyDao, id);
        AuditContext.recordPatientId(resolvePatientId(imagingOrderDao, study));

        String newUid = request.studyInstanceUid();
        if (newUid != null && !hasAnyRole(currentAuth(), UserRole.TECHNICIAN)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Chi TECHNICIAN duoc dat study_instance_uid");
        }
        StudyStatus status = parseStoredStatus(study);
        if (NON_EDITABLE_STATUSES.contains(status)) {
            throw new ApiException(HttpStatus.CONFLICT, "STUDY_NOT_EDITABLE",
                    "Ca chup o trang thai " + status.name() + " khong duoc sua");
        }
        validateServiceItemAndDevice(request.serviceItemId(), request.deviceId());
        if (newUid != null && !newUid.equals(study.getStudyInstanceUid())
                && studyLookupDao.existsOtherStudyWithInstanceUid(newUid, id)) {
            throw new ApiException(HttpStatus.CONFLICT, "STUDY_INSTANCE_UID_DUPLICATE",
                    "study_instance_uid da duoc gan cho mot ca chup khac");
        }

        if (request.serviceItemId() != null) study.setServiceItemId(request.serviceItemId());
        if (request.deviceId() != null) study.setDeviceId(request.deviceId());
        if (request.scheduledAt() != null) study.setScheduledAt(request.scheduledAt());
        if (request.startedAt() != null) study.setStartedAt(request.startedAt());
        if (request.completedAt() != null) study.setCompletedAt(request.completedAt());
        if (newUid != null) study.setStudyInstanceUid(newUid);

        return studyMapper.toResponse(studyDao.save(study));
    }

    /* ------------------------------------------------------ Tiện ích nội bộ */

    /**
     * Ghép thông tin bệnh nhân, chỉ định, dịch vụ, máy chụp, khoa, báo cáo hiện hành và người đọc/duyệt
     * cho một trang kết quả worklist, để Frontend ở chế độ LIVE dựng trực tiếp bảng từ `GET /studies`.
     *
     * Mỗi loại dữ liệu nạp theo lô bằng MỘT truy vấn qua StudyLookupDao, không tra theo từng dòng (N+1).
     */
    private List<StudyResponse> enrichWorklistItems(List<Study> studies) {
        if (studies.isEmpty()) {
            return List.of();
        }
        LocalDate today = LocalDate.now(clock);
        Map<Long, ImagingOrder> orders = lookup(ImagingOrder.class, collectIds(studies, Study::getOrderId),
                ImagingOrder::getId);
        Map<Long, Patient> patients = lookup(Patient.class, collectIds(orders.values(), ImagingOrder::getPatientId),
                Patient::getId);
        Map<Long, Department> departments = lookup(Department.class,
                collectIds(orders.values(), ImagingOrder::getOrderingDepartmentId), Department::getId);
        Map<Long, ServiceItem> services = lookup(ServiceItem.class, collectIds(studies, Study::getServiceItemId),
                ServiceItem::getId);
        Map<Long, Device> devices = lookup(Device.class, collectIds(studies, Study::getDeviceId), Device::getId);
        Map<Long, AppUser> users = lookup(AppUser.class, userIdsOf(studies), AppUser::getId);
        Map<Long, Report> reports = byId(studyLookupDao.findCurrentReportsByStudyIds(
                collectIds(studies, Study::getId)), Report::getStudyId);

        List<StudyResponse> out = new ArrayList<>(studies.size());
        for (Study study : studies) {
            ImagingOrder order = orders.get(study.getOrderId());
            Patient patient = order == null ? null : patients.get(order.getPatientId());
            Department department = order == null ? null : departments.get(order.getOrderingDepartmentId());

            out.add(studyMapper.toResponse(study).withWorklistRelations(
                    toUserRef(users.get(study.getPerformedByUserId())),
                    toUserRef(users.get(study.getReadingUserId())),
                    toUserRef(users.get(study.getApprovingUserId())),
                    patient == null ? null : toPatientResponseWithAge(patient, patientMapper, today),
                    order == null ? null : imagingOrderMapper.toResponse(order, List.of()),
                    serviceItemMapper.toResponse(services.get(study.getServiceItemId())),
                    deviceMapper.toResponse(devices.get(study.getDeviceId())),
                    departmentMapper.toResponse(department),
                    reportMapper.toResponse(reports.get(study.getId()))));
        }
        return out;
    }

    /** Nạp các bản ghi theo id bằng một truy vấn, trả về map tra theo id. */
    private <T> Map<Long, T> lookup(Class<T> entityType, List<Long> ids, Function<T, Long> idGetter) {
        return byId(studyLookupDao.findAllByIds(entityType, ids), idGetter);
    }

    /** Id của mọi người thực hiện, người đọc và người duyệt trong danh sách ca. */
    private static List<Long> userIdsOf(List<Study> studies) {
        return studies.stream()
                .flatMap(s -> Stream.of(s.getPerformedByUserId(), s.getReadingUserId(), s.getApprovingUserId()))
                .filter(Objects::nonNull)
                .distinct()
                .toList();
    }

    private static UserRef toUserRef(AppUser user) {
        return user == null ? null : new UserRef(user.getId(), user.getUsername(), user.getFullName());
    }

    private UserRef toUserRef(Long userId) {
        if (userId == null) {
            return null;
        }
        return toUserRef(appUserDao.findById(userId).orElse(null));
    }

    /**
     * Cấp accession_number kế tiếp của ngày.
     *
     * Bỏ qua số đã bị dùng (dữ liệu nhập tay hoặc seed tạo sau khi khởi tạo sequence) thay vì để
     * ràng buộc UNIQUE vỡ thành lỗi 500. Hết số trong ngày thì trả 409.
     */
    private String nextAccessionNumber(LocalDate date) {
        String key = AccessionNumberGenerator.sequenceKey(date);
        while (true) {
            int sequence = dailySequenceDao.next(key);
            if (sequence > AccessionNumberGenerator.MAX_SEQUENCE_PER_DAY) {
                throw new ApiException(HttpStatus.CONFLICT, "ACCESSION_SEQUENCE_EXHAUSTED",
                        "Da het so accession_number trong ngay " + date
                                + " (toi da " + AccessionNumberGenerator.MAX_SEQUENCE_PER_DAY + ")");
            }
            String candidate = AccessionNumberGenerator.format(date, sequence);
            if (studyDao.findByAccessionNumber(candidate).isEmpty()) {
                return candidate;
            }
        }
    }

    /** Chuẩn hóa bộ lọc — một nhánh code với status-counts và cây khoa, xem {@link WorklistFilterSupport}. */
    private StudyDao.FilterCriteria toFilterCriteria(WorklistFilterRequest filter) {
        return WorklistFilterSupport.toFilterCriteria(filter, departmentDao, true);
    }

    /** Kiểm dịch vụ và máy chụp có tồn tại; không có thì trả 422. */
    private void validateServiceItemAndDevice(Long serviceItemId, Long deviceId) {
        if (serviceItemId != null && serviceItemDao.findById(serviceItemId).isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "STUDY_SERVICE_ITEM_NOT_FOUND",
                    "Khong tim thay dich vu id=" + serviceItemId);
        }
        if (deviceId != null && deviceDao.findById(deviceId).isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "STUDY_DEVICE_NOT_FOUND",
                    "Khong tim thay may id=" + deviceId);
        }
    }
}
