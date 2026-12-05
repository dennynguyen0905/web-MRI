package com.vrris.pacs.service.impl;

import com.vrris.pacs.audit.AuditContext;
import com.vrris.pacs.audit.Audited;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.dao.StudyLookupDao;
import com.vrris.pacs.dto.response.ExportDocumentResponse;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.enums.WorklistTimeField;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.Device;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Report;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.model.Study;
import com.vrris.pacs.rule.PatientListCsvExporter;
import com.vrris.pacs.service.StudyExportService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import static com.vrris.pacs.service.impl.ServiceSupport.MAX_EXPORT_ROWS;
import static com.vrris.pacs.service.impl.ServiceSupport.SortSpec;
import static com.vrris.pacs.service.impl.ServiceSupport.blankToNull;
import static com.vrris.pacs.service.impl.ServiceSupport.normalizeLower;
import static com.vrris.pacs.service.impl.ServiceSupport.parseEnumOrNull;
import static com.vrris.pacs.service.impl.ServiceSupport.parseSort;

/**
 * Xuất worklist ca chụp ra CSV.
 *
 * Số truy vấn CỐ ĐỊNH, không N+1: một truy vấn tìm ca chụp (hoặc lấy theo chỉ định), rồi mỗi loại
 * dữ liệu liên quan được nạp theo lô qua StudyLookupDao.
 *
 * Không cắt bớt âm thầm: nếu bộ lọc khớp nhiều hơn giới hạn xuất thì trả 422 EXPORT_TOO_MANY_ROWS.
 * Tham số q vẫn lọc trong bộ nhớ vì DAO chưa có điều kiện OR nhiều cột, nhưng vì đã chặn trường hợp
 * vượt giới hạn nên không mất dòng.
 */
@Service
public class StudyExportServiceImpl implements StudyExportService {

    private static final WorklistTimeField DEFAULT_TIME_FIELD = WorklistTimeField.SCHEDULED;

    private final StudyDao studyDao;
    private final StudyLookupDao studyLookupDao;
    private final Clock clock;

    /** Khởi tạo với DAO ca chụp và DAO tra cứu theo lô. */
    public StudyExportServiceImpl(StudyDao studyDao, StudyLookupDao studyLookupDao, Clock clock) {
        this.studyDao = studyDao;
        this.studyLookupDao = studyLookupDao;
        this.clock = clock;
    }

    /** Xuất worklist ra CSV: lấy ca chụp, nạp theo lô dữ liệu liên quan, rồi lọc và dựng từng dòng. */
    @Override
    @Transactional
    @Audited(action = AuditAction.EXPORT, entityType = AuditEntityType.STUDY)
    public ExportDocumentResponse exportCsv(Long orderId, String status, Long deviceId,
                                            String q, String patientCode, String fullName, String sort) {
        SortSpec sortSpec = parseSort(sort, StudyServiceImpl.SORTABLE_FIELDS, "scheduledAt", true);
        StudyStatus normalizedStatus = parseEnumOrNull(status, StudyStatus.class, "status");

        List<Study> studies = orderId != null
                ? findByOrder(orderId, normalizedStatus, deviceId)
                : searchStudies(normalizedStatus, deviceId, patientCode, fullName, sortSpec);

        Map<Long, ImagingOrder> orders = byId(studyLookupDao.findAllByIds(ImagingOrder.class,
                collect(studies, Study::getOrderId)), ImagingOrder::getId);
        Map<Long, Patient> patients = byId(studyLookupDao.findAllByIds(Patient.class,
                collect(orders.values(), ImagingOrder::getPatientId)), Patient::getId);
        Map<Long, ServiceItem> services = byId(studyLookupDao.findAllByIds(ServiceItem.class,
                collect(studies, Study::getServiceItemId)), ServiceItem::getId);
        Map<Long, Device> devices = byId(studyLookupDao.findAllByIds(Device.class,
                collect(studies, Study::getDeviceId)), Device::getId);
        Map<Long, Report> reports = byId(studyLookupDao.findCurrentReportsByStudyIds(
                collect(studies, Study::getId)), Report::getStudyId);

        String normQ = normalizeLower(q);
        String normCode = normalizeLower(patientCode);
        String normName = normalizeLower(fullName);

        List<PatientListCsvExporter.StudyWorklistRow> rows = new ArrayList<>();
        Set<Long> distinctPatientIds = new LinkedHashSet<>();
        for (Study study : studies) {
            ImagingOrder order = orders.get(study.getOrderId());
            Patient patient = order == null ? null : patients.get(order.getPatientId());
            if (!matchesPatientFilters(study, order, patient, normQ, normCode, normName)) {
                continue;
            }
            if (patient != null && patient.getId() != null) {
                distinctPatientIds.add(patient.getId());
            }
            rows.add(toCsvRow(study, order, patient, services.get(study.getServiceItemId()),
                    devices.get(study.getDeviceId()), reports.get(study.getId())));
        }

        // Chỉ gán patient_id khi danh sách xuất thuộc đúng một bệnh nhân.
        // Khai báo rõ ở đây, không để aspect tự suy ra.
        Long singlePatientId = distinctPatientIds.size() == 1 ? distinctPatientIds.iterator().next() : null;
        AuditContext.recordPatientId(singlePatientId);
        LocalDate today = LocalDate.now(clock);
        return new ExportDocumentResponse(
                PatientListCsvExporter.studyListFileName(today),
                "text/csv;charset=UTF-8",
                PatientListCsvExporter.exportStudies(rows, today),
                rows.size(),
                singlePatientId);
    }

    /** Lấy toàn bộ ca của một chỉ định (số lượng nhỏ) rồi lọc trạng thái và máy trong bộ nhớ. */
    private List<Study> findByOrder(Long orderId, StudyStatus status, Long deviceId) {
        return studyDao.findByOrderId(orderId).stream()
                .filter(s -> status == null || status == s.getStatus())
                .filter(s -> deviceId == null || deviceId.equals(s.getDeviceId()))
                .toList();
    }

    /** Tìm ca chụp qua DAO; số dòng khớp vượt giới hạn xuất thì trả 422. */
    private List<Study> searchStudies(StudyStatus status, Long deviceId, String patientCode, String fullName,
                                      SortSpec sortSpec) {
        StudyDao.FilterCriteria filter = new StudyDao.FilterCriteria(
                null, deviceId == null ? null : List.of(deviceId), null, null,
                blankToNull(patientCode), blankToNull(fullName), null, null,
                DEFAULT_TIME_FIELD, null, null);
        StudyDao.SearchCriteria criteria = new StudyDao.SearchCriteria(
                filter, status == null ? null : List.of(status),
                1, MAX_EXPORT_ROWS, sortSpec.field(), sortSpec.ascending());
        StudyDao.SearchResult result = studyDao.search(criteria);
        if (result.total() > MAX_EXPORT_ROWS) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "EXPORT_TOO_MANY_ROWS",
                    "Bo loc khop " + result.total() + " ca chup, vuot gioi han xuat " + MAX_EXPORT_ROWS
                            + " dong - hay thu hep bo loc");
        }
        return result.items();
    }

    /** Lấy danh sách id không null, không trùng từ một tập đối tượng. */
    private static <T> List<Long> collect(Collection<T> items, Function<T, Long> idGetter) {
        return items.stream().map(idGetter).filter(Objects::nonNull).distinct().toList();
    }

    /** Dựng map tra nhanh theo id. */
    private static <T> Map<Long, T> byId(List<T> items, Function<T, Long> idGetter) {
        return items.stream().collect(Collectors.toMap(idGetter, Function.identity(), (a, b) -> a));
    }

    /** Dựng một dòng CSV từ ca chụp cùng các dữ liệu liên quan. */
    private PatientListCsvExporter.StudyWorklistRow toCsvRow(Study study, ImagingOrder order, Patient patient,
                                                             ServiceItem service, Device device, Report report) {
        return new PatientListCsvExporter.StudyWorklistRow(
                study.getAccessionNumber(),
                study.getStatus(),
                order == null ? null : order.getOrderCode(),
                order == null ? null : order.getVisitCode(),
                order == null ? null : order.getPatientClass(),
                patient == null ? null : patient.getPatientCode(),
                patient == null ? null : patient.getFullName(),
                patient == null ? null : patient.getDateOfBirth(),
                patient == null || patient.getDobPrecision() == null
                        ? DobPrecision.DAY : patient.getDobPrecision(),
                patient == null ? null : patient.getGender(),
                patient == null ? null : patient.getSocialInsuranceNo(),
                service == null ? null : service.getName(),
                service == null ? null : service.getModality(),
                service == null ? null : service.getBodyPart(),
                device == null ? null : device.getName(),
                order == null ? null : order.getOrderingDoctorName(),
                order == null ? null : order.getClinicalDiagnosis(),
                report == null ? null : report.getConclusion(),
                study.getScheduledAt(),
                study.getStartedAt(),
                study.getCompletedAt());
    }

    /** Ca chụp có khớp điều kiện tìm theo mã, tên bệnh nhân, mã phiếu hoặc mã hồ sơ hay không. */
    private boolean matchesPatientFilters(Study study, ImagingOrder order, Patient patient,
                                          String normQ, String normCode, String normName) {
        String pCode = lower(patient == null ? null : patient.getPatientCode());
        String pName = lower(patient == null ? null : patient.getFullName());
        String oCode = lower(order == null ? null : order.getOrderCode());
        String accNo = lower(study.getAccessionNumber());

        if (normCode != null && !pCode.contains(normCode)) return false;
        if (normName != null && !pName.contains(normName)) return false;
        return normQ == null || pCode.contains(normQ) || pName.contains(normQ)
                || oCode.contains(normQ) || accNo.contains(normQ);
    }

    /** Về chữ thường để so sánh không phân biệt hoa thường; null thành chuỗi rỗng. */
    private static String lower(String value) {
        return value == null ? "" : value.toLowerCase(Locale.ROOT);
    }
}
