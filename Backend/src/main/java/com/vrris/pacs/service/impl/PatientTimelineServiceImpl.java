package com.vrris.pacs.service.impl;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.audit.AuditContext;
import com.vrris.pacs.audit.Audited;
import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dao.ClinicalSnapshotDao;
import com.vrris.pacs.dao.ImagingOrderDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.dao.StudyLookupDao;
import com.vrris.pacs.dto.response.PatientResponse;
import com.vrris.pacs.dto.response.PatientTimelineClinical;
import com.vrris.pacs.dto.response.PatientTimelineEncounter;
import com.vrris.pacs.dto.response.PatientTimelineReport;
import com.vrris.pacs.dto.response.PatientTimelineResponse;
import com.vrris.pacs.dto.response.PatientTimelineStudy;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.enums.UserRole;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.integration.PacsGateway;
import com.vrris.pacs.mapper.PatientMapper;
import com.vrris.pacs.mapper.PatientTimelineMapper;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.ClinicalSnapshot;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Report;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.model.Study;
import com.vrris.pacs.service.PatientTimelineService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;

import static com.vrris.pacs.service.impl.ServiceSupport.currentAuth;
import static com.vrris.pacs.service.impl.ServiceSupport.currentUser;
import static com.vrris.pacs.service.impl.ServiceSupport.hasAuthority;
import static com.vrris.pacs.service.impl.ServiceSupport.toPatientResponseWithAge;

/**
 * Hồ sơ / lịch sử khám theo bệnh nhân.
 *
 * Nạp theo lô để tránh N+1: một truy vấn lấy mọi chỉ định của bệnh nhân, rồi mỗi loại dữ liệu liên quan
 * (ca chụp, báo cáo hiện hành, dịch vụ, khoa, dữ liệu lâm sàng) đúng MỘT truy vấn theo danh sách id.
 */
@Service
public class PatientTimelineServiceImpl implements PatientTimelineService {

    private final PatientDao patientDao;
    private final ImagingOrderDao imagingOrderDao;
    private final StudyDao studyDao;
    private final ClinicalSnapshotDao clinicalSnapshotDao;
    private final StudyLookupDao studyLookupDao;
    private final AppUserDao appUserDao;
    private final PatientMapper patientMapper;
    private final PatientTimelineMapper timelineMapper;
    private final ObjectMapper objectMapper;
    private final PacsGateway pacsGateway;
    private final Clock clock;

    public PatientTimelineServiceImpl(PatientDao patientDao, ImagingOrderDao imagingOrderDao, StudyDao studyDao,
                                      ClinicalSnapshotDao clinicalSnapshotDao, StudyLookupDao studyLookupDao,
                                      AppUserDao appUserDao, PatientMapper patientMapper,
                                      PatientTimelineMapper timelineMapper, ObjectMapper objectMapper, PacsGateway pacsGateway,
                                      Clock clock) {
        this.patientDao = patientDao;
        this.imagingOrderDao = imagingOrderDao;
        this.studyDao = studyDao;
        this.clinicalSnapshotDao = clinicalSnapshotDao;
        this.studyLookupDao = studyLookupDao;
        this.appUserDao = appUserDao;
        this.patientMapper = patientMapper;
        this.timelineMapper = timelineMapper;
        this.objectMapper = objectMapper;
        this.pacsGateway = pacsGateway;
        this.clock = clock;
    }

    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.PATIENT, patientIdArg = 0, entityIdArg = 0)
    public PatientTimelineResponse getTimeline(Long patientId) {
        Patient patient = patientDao.findById(patientId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "PATIENT_NOT_FOUND",
                        "Khong tim thay benh nhan id=" + patientId));
        // Đọc hồ sơ (gồm thông tin lâm sàng) của bệnh nhân: audit_log.patient_id bắt buộc phải có.
        AuditContext.recordPatientId(patientId);
        PatientResponse patientResponse = toPatientResponseWithAge(patient, patientMapper, LocalDate.now(clock));

        List<ImagingOrder> orders = imagingOrderDao.findByPatientIdNewestFirst(patientId);
        if (orders.isEmpty()) {
            return new PatientTimelineResponse(patientResponse, List.of());
        }

        List<Long> orderIds = ids(orders, ImagingOrder::getId);
        List<Study> studies = studyDao.findByOrderIds(orderIds);
        Map<Long, List<Study>> studiesByOrder = studies.stream()
                .collect(Collectors.groupingBy(Study::getOrderId));
        Map<Long, Report> currentReportByStudy = studyLookupDao
                .findCurrentReportsByStudyIds(ids(studies, Study::getId)).stream()
                .collect(Collectors.toMap(Report::getStudyId, Function.identity(), (a, b) -> a));
        Map<Long, ServiceItem> serviceItems = byId(studyLookupDao.findAllByIds(ServiceItem.class,
                ids(studies, Study::getServiceItemId)), ServiceItem::getId);
        Map<Long, Department> departments = byId(studyLookupDao.findAllByIds(Department.class,
                ids(orders, ImagingOrder::getOrderingDepartmentId)), Department::getId);
        Map<String, Boolean> imageInPacs = imageAvailability(studies);

        // D34: chỉ nạp dữ liệu lâm sàng của những chỉ định người gọi được phép xem.
        Predicate<ImagingOrder> clinicalVisible = clinicalVisibility();
        List<Long> visibleOrderIds = orders.stream().filter(clinicalVisible).map(ImagingOrder::getId).toList();
        Map<Long, ClinicalSnapshot> snapshotByOrder = clinicalSnapshotDao.findByOrderIds(visibleOrderIds).stream()
                .collect(Collectors.toMap(ClinicalSnapshot::getOrderId, Function.identity(), (a, b) -> a));

        List<PatientTimelineEncounter> encounters = orders.stream()
                .map(order -> toEncounter(order, studiesByOrder.getOrDefault(order.getId(), List.of()),
                        currentReportByStudy, serviceItems, departments.get(order.getOrderingDepartmentId()),
                        clinicalVisible.test(order), snapshotByOrder.get(order.getId()), imageInPacs))
                .toList();
        return new PatientTimelineResponse(patientResponse, encounters);
    }

    /**
     * Hỏi PACS (một lần cho mỗi StudyInstanceUID khác nhau) xem ca nào có ảnh thật. Khoá thiếu trong map = không
     * hỏi được PACS; PACS ngừng trả lời thì bỏ qua các ca còn lại để không kéo chậm cả màn hình.
     */
    private Map<String, Boolean> imageAvailability(List<Study> studies) {
        Map<String, Boolean> result = new HashMap<>();
        for (Study study : studies) {
            String uid = study.getStudyInstanceUid();
            if (uid == null || uid.isBlank() || result.containsKey(uid)) {
                continue;
            }
            Boolean exists = pacsGateway.studyExists(uid);
            if (exists == null) {
                break;
            }
            result.put(uid, exists);
        }
        return result;
    }

    private PatientTimelineEncounter toEncounter(ImagingOrder order, List<Study> studies,
                                                 Map<Long, Report> currentReportByStudy,
                                                 Map<Long, ServiceItem> serviceItems, Department department,
                                                 boolean clinicalVisible, ClinicalSnapshot snapshot,
                                                 Map<String, Boolean> imageInPacs) {
        List<PatientTimelineStudy> studyResponses = studies.stream()
                .map(study -> {
                    Report report = currentReportByStudy.get(study.getId());
                    PatientTimelineReport reportResponse = report == null ? null : timelineMapper.toReport(report);
                    String uid = study.getStudyInstanceUid();
                    Boolean hasImage = (uid == null || uid.isBlank()) ? Boolean.FALSE : imageInPacs.get(uid);
                    return timelineMapper.toStudy(study, serviceItems.get(study.getServiceItemId()), reportResponse,
                            hasImage);
                })
                .toList();
        PatientTimelineClinical clinical = (clinicalVisible && snapshot != null)
                ? timelineMapper.toClinical(snapshot, parsePayload(snapshot))
                : null;
        return timelineMapper.toEncounter(order, department == null ? null : department.getName(),
                studyResponses, clinical, !clinicalVisible);
    }

    /**
     * Quy tắc D34, cùng nội dung với enforceClinicianScope của ImagingOrderServiceImpl và
     * ClinicalSnapshotServiceImpl nhưng không ném 403: CLINICIAN chỉ xem dữ liệu lâm sàng của chỉ định do chính
     * mình chỉ định (so full_name của app_user với ordering_doctor_name); vai trò khác thì thấy hết.
     * Tên người gọi chỉ tra một lần cho cả hồ sơ.
     */
    private Predicate<ImagingOrder> clinicalVisibility() {
        if (!hasAuthority(currentAuth(), UserRole.CLINICIAN.authority())) {
            return order -> true;
        }
        String fullName = currentUser(appUserDao).map(AppUser::getFullName).orElse(null);
        return order -> fullName != null && fullName.equals(order.getOrderingDoctorName());
    }

    private JsonNode parsePayload(ClinicalSnapshot snapshot) {
        try {
            return objectMapper.readTree(snapshot.getPayload());
        } catch (JsonProcessingException e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR",
                    "Du lieu lam sang cua chi dinh id=" + snapshot.getOrderId() + " khong phai JSON hop le.");
        }
    }

    private static <T> List<Long> ids(Collection<T> items, Function<T, Long> idOf) {
        return items.stream().map(idOf).distinct().toList();
    }

    private static <T> Map<Long, T> byId(Collection<T> items, Function<T, Long> idOf) {
        Map<Long, T> map = new HashMap<>();
        items.forEach(item -> map.put(idOf.apply(item), item));
        return map;
    }
}
