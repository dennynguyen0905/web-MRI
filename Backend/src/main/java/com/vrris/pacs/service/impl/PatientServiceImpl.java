package com.vrris.pacs.service.impl;

import com.vrris.pacs.audit.AuditContext;
import com.vrris.pacs.audit.Audited;
import com.vrris.pacs.dao.DailySequenceDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dto.request.ListExportEventRequest;
import com.vrris.pacs.dto.request.PatientCreateRequest;
import com.vrris.pacs.dto.request.PatientUpdateRequest;
import com.vrris.pacs.dto.response.ExportDocumentResponse;
import com.vrris.pacs.dto.response.PatientPageResponse;
import com.vrris.pacs.dto.response.PatientResponse;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;
import com.vrris.pacs.enums.UserRole;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.mapper.PatientMapper;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.rule.PatientCodeGenerator;
import com.vrris.pacs.rule.PatientDuplicateRule;
import com.vrris.pacs.rule.PatientIdentityRule;
import com.vrris.pacs.rule.PatientListCsvExporter;
import com.vrris.pacs.service.PatientService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static com.vrris.pacs.service.impl.ServiceSupport.MAX_EXPORT_ROWS;
import static com.vrris.pacs.service.impl.ServiceSupport.SortSpec;
import static com.vrris.pacs.service.impl.ServiceSupport.blankToNull;
import static com.vrris.pacs.service.impl.ServiceSupport.currentAuth;
import static com.vrris.pacs.service.impl.ServiceSupport.currentUsername;
import static com.vrris.pacs.service.impl.ServiceSupport.hasAnyAuthority;
import static com.vrris.pacs.service.impl.ServiceSupport.parseSort;
import static com.vrris.pacs.service.impl.ServiceSupport.rejectTooManyExportRows;
import static com.vrris.pacs.service.impl.ServiceSupport.safePage;
import static com.vrris.pacs.service.impl.ServiceSupport.safePageSize;
import static com.vrris.pacs.service.impl.ServiceSupport.toPatientResponseWithAge;

/** Tra cứu, tạo, sửa và xuất danh sách bệnh nhân. */
@Service
public class PatientServiceImpl implements PatientService {

    private static final Map<String, String> SORTABLE_FIELDS = Map.of(
            "patient_code", "patientCode",
            "full_name", "fullName",
            "date_of_birth", "dateOfBirth",
            "created_at", "createdAt"
    );

    private final PatientDao patientDao;
    private final PatientMapper patientMapper;
    private final DailySequenceDao dailySequenceDao;
    private final Clock clock;

    /** Khởi tạo với DAO và mapper của bệnh nhân. */
    public PatientServiceImpl(PatientDao patientDao, PatientMapper patientMapper,
                              DailySequenceDao dailySequenceDao, Clock clock) {
        this.patientDao = patientDao;
        this.patientMapper = patientMapper;
        this.dailySequenceDao = dailySequenceDao;
        this.clock = clock;
    }

    /** Tra cứu bệnh nhân theo từ khóa, mã hoặc tên; có phân trang, sắp xếp và kèm tuổi. */
    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.PATIENT)
    public PatientPageResponse search(String q, String patientCode, String fullName, String phone,
                                       Integer page, Integer pageSize, String sort) {
        int resolvedPage = safePage(page);
        int resolvedPageSize = safePageSize(pageSize);
        SortSpec sortSpec = parseSort(sort, SORTABLE_FIELDS, "fullName", true);

        // Có gửi `phone` mà không phải số điện thoại hợp lệ (quá ngắn, toàn chữ) thì KHÔNG có hồ sơ nào
        // khớp: trả rỗng chứ không được bỏ bộ lọc rồi trả cả danh sách.
        String normalizedPhone = PatientDuplicateRule.normalizePhone(phone);
        if (blankToNull(phone) != null && normalizedPhone == null) {
            return new PatientPageResponse(resolvedPage, resolvedPageSize, 0, List.of());
        }

        PatientDao.SearchCriteria criteria = new PatientDao.SearchCriteria(
                blankToNull(q), blankToNull(patientCode), blankToNull(fullName), normalizedPhone,
                resolvedPage, resolvedPageSize, sortSpec.field(), sortSpec.ascending());
        PatientDao.SearchResult result = patientDao.search(criteria);

        List<PatientResponse> items = result.items().stream()
                .map(p -> toPatientResponseWithAge(p, patientMapper, LocalDate.now(clock)))
                .toList();
        return new PatientPageResponse(resolvedPage, resolvedPageSize, result.total(), items);
    }

    /** Chi tiết một bệnh nhân, kèm tuổi. */
    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.PATIENT, patientIdArg = 0, entityIdArg = 0)
    public PatientResponse getById(Long id) {
        return toPatientResponseWithAge(findOrThrow(id), patientMapper, LocalDate.now(clock));
    }

    /**
     * Tạo bệnh nhân mới; chặn trùng mã bệnh nhân và chặn nghi trùng người qua số BHXH.
     *
     * Không gửi {@code patientCode} thì hệ thống tự cấp mã theo thứ tự tiếp nhận trong ngày
     * (xem {@link #nextPatientCode(LocalDate)}) — tiếp nhận không phải gõ mã bằng tay nữa.
     */
    @Override
    @Transactional
    @Audited(action = AuditAction.CREATE, entityType = AuditEntityType.PATIENT)
    public PatientResponse create(PatientCreateRequest request) {
        LocalDate today = LocalDate.now(clock);
        requireAcceptedGender(request.gender());
        String requestedCode = blankToNull(request.patientCode());
        if (requestedCode != null && patientDao.findByPatientCode(requestedCode).isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "PATIENT_DUPLICATE_CODE",
                    "Ma benh nhan '" + requestedCode + "' da ton tai");
        }
        rejectSuspectedDuplicateBhxh(request.socialInsuranceNo(), null);
        PatientDuplicateSupport.rejectSuspectedDuplicate(
                patientDao, request.phone(), request.fullName(), request.dateOfBirth(), null);

        Patient entity = patientMapper.toEntity(request);
        entity.setPatientCode(requestedCode != null ? requestedCode : nextPatientCode(today));
        String actor = currentUsername();
        entity.setCreatedBy(actor);
        entity.setUpdatedBy(actor);

        Patient saved = patientDao.save(entity);
        AuditContext.recordPatientId(saved.getId());
        return toPatientResponseWithAge(saved, patientMapper, today);
    }

    /** Giới tính chỉ nhận Nam (M) hoặc Nữ (F) khi tạo / sửa hồ sơ ({@link PatientIdentityRule}). */
    private static void requireAcceptedGender(Gender gender) {
        if (!PatientIdentityRule.isAcceptedGender(gender)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Gioi tinh chi nhan Nam (M) hoac Nu (F)");
        }
    }

    /**
     * Cấp patient_code kế tiếp của ngày.
     *
     * Cùng cách làm với order_code (`ImagingOrderServiceImpl.nextOrderCode`): số thứ tự lấy nguyên tử
     * từ bảng daily_sequence, bỏ qua mã đã bị dùng (dữ liệu seed hoặc mã nhập tay) thay vì để ràng
     * buộc UNIQUE vỡ thành lỗi 500. Hết số trong ngày thì trả 409.
     */
    private String nextPatientCode(LocalDate date) {
        String key = PatientCodeGenerator.sequenceKey(date);
        while (true) {
            int sequence = dailySequenceDao.next(key);
            if (sequence > PatientCodeGenerator.MAX_SEQUENCE_PER_DAY) {
                throw new ApiException(HttpStatus.CONFLICT, "PATIENT_CODE_SEQUENCE_EXHAUSTED",
                        "Da het so ma benh nhan trong ngay " + date
                                + " (toi da " + PatientCodeGenerator.MAX_SEQUENCE_PER_DAY + ")");
            }
            String candidate = PatientCodeGenerator.format(date, sequence);
            if (patientDao.findByPatientCode(candidate).isEmpty()) {
                return candidate;
            }
        }
    }

    /** Sửa thông tin bệnh nhân; chặn CLINICIAN đổi trường định danh và chặn nghi trùng số BHXH. */
    @Override
    @Transactional
    @Audited(action = AuditAction.UPDATE, entityType = AuditEntityType.PATIENT, patientIdArg = 0, entityIdArg = 0)
    public PatientResponse update(Long id, PatientUpdateRequest request) {
        Patient patient = findOrThrow(id);

        if (!hasAnyAuthority(currentAuth(), UserRole.TECHNICIAN.authority()) && hasIdentityFieldChange(patient, request)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "CLINICIAN khong duoc sua cac truong dinh danh benh nhan (D24)");
        }

        if (request.gender() != null) {
            requireAcceptedGender(request.gender());
        }
        if (request.socialInsuranceNo() != null && !PatientIdentityRule.hasSocialInsuranceNo(request.socialInsuranceNo())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR",
                    "Ma BHXH la truong bat buoc, khong duoc de trong");
        }
        rejectSuspectedDuplicateBhxh(request.socialInsuranceNo(), id);

        // Chỉ kiểm khi sửa đúng một trong ba trường tạo nên "nghi trùng người". Sửa địa chỉ của một hồ sơ
        // đã lỡ trùng từ trước (dữ liệu cũ) không bị chặn oan.
        if (changed(request.phone(), patient.getPhone()) || changed(request.fullName(), patient.getFullName())
                || changed(request.dateOfBirth(), patient.getDateOfBirth())) {
            PatientDuplicateSupport.rejectSuspectedDuplicate(patientDao,
                    request.phone() != null ? request.phone() : patient.getPhone(),
                    request.fullName() != null ? request.fullName() : patient.getFullName(),
                    request.dateOfBirth() != null ? request.dateOfBirth() : patient.getDateOfBirth(),
                    id);
        }

        patientMapper.updateEntityFromRequest(request, patient);
        patient.setUpdatedBy(currentUsername());

        return toPatientResponseWithAge(patientDao.save(patient), patientMapper, LocalDate.now(clock));
    }

    /** Xuất danh sách bệnh nhân theo bộ lọc ra CSV; khớp nhiều hơn giới hạn xuất thì trả 422, không cắt bớt. */
    @Override
    @Transactional
    @Audited(action = AuditAction.EXPORT, entityType = AuditEntityType.PATIENT)
    public ExportDocumentResponse exportCsv(String q, String patientCode, String fullName, String sort) {
        SortSpec sortSpec = parseSort(sort, SORTABLE_FIELDS, "fullName", true);
        PatientDao.SearchCriteria criteria = new PatientDao.SearchCriteria(
                blankToNull(q), blankToNull(patientCode), blankToNull(fullName), null,
                1, MAX_EXPORT_ROWS, sortSpec.field(), sortSpec.ascending());
        PatientDao.SearchResult result = patientDao.search(criteria);
        rejectTooManyExportRows(result.total(), "benh nhan");

        List<PatientListCsvExporter.PatientRow> rows = result.items().stream()
                .map(p -> new PatientListCsvExporter.PatientRow(
                        p.getPatientCode(),
                        p.getHisPatientId(),
                        p.getFullName(),
                        p.getDateOfBirth(),
                        p.getDobPrecision() == null ? DobPrecision.DAY : p.getDobPrecision(),
                        p.getGender(),
                        p.getSocialInsuranceNo(),
                        p.getPhone(),
                        p.getAddress(),
                        p.getCreatedAt()
                ))
                .toList();

        // Chỉ gán patient_id khi danh sách xuất thuộc ĐÚNG MỘT bệnh nhân; 0 hoặc nhiều thì để null.
        // Khai báo rõ ở đây, không để aspect tự suy ra.
        Long singlePatientId = result.items().size() == 1 ? result.items().get(0).getId() : null;
        AuditContext.recordPatientId(singlePatientId);
        LocalDate today = LocalDate.now(clock);
        return new ExportDocumentResponse(
                PatientListCsvExporter.patientListFileName(today),
                "text/csv;charset=UTF-8",
                PatientListCsvExporter.exportPatients(rows, today),
                rows.size(),
                singlePatientId);
    }

    /** Ghi nhận một lần người dùng xuất hoặc in danh sách; chỉ ghi audit, không trả dữ liệu. */
    @Override
    @Transactional
    @Audited(action = AuditAction.EXPORT, entityType = AuditEntityType.PATIENT)
    public void recordExportEvent(ListExportEventRequest request) {
        if (request.patientId() != null) {
            findOrThrow(request.patientId());
        }
        AuditContext.recordPatientId(request.patientId());
    }

    /**
     * Request có thực sự đổi giá trị của một trường định danh so với dữ liệu đang lưu hay không.
     *
     * Chỉ coi là "sửa trường định danh" khi giá trị gửi lên KHÁC giá trị hiện tại: form phía frontend gửi
     * lại cả những trường không đổi, nên nếu so theo kiểu "có gửi là có sửa" thì CLINICIAN chỉ sửa số
     * điện thoại cũng bị chặn 403 oan.
     */
    private boolean hasIdentityFieldChange(Patient patient, PatientUpdateRequest request) {
        return changed(request.fullName(), patient.getFullName())
                || changed(request.dateOfBirth(), patient.getDateOfBirth())
                || changed(request.dobPrecision(), patient.getDobPrecision())
                || changed(request.gender(), patient.getGender())
                || changed(request.socialInsuranceNo(), patient.getSocialInsuranceNo());
    }

    /** Coi là "đổi" chỉ khi giá trị mới khác null và khác giá trị hiện tại. */
    private static boolean changed(Object requested, Object current) {
        return requested != null && !requested.equals(current);
    }

    /** Tìm bệnh nhân theo id; không có thì trả 404. */
    private Patient findOrThrow(Long id) {
        return patientDao.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "PATIENT_NOT_FOUND",
                        "Khong tim thay benh nhan id=" + id));
    }

    /** Chặn tạo hoặc sửa nếu số BHXH đã gắn với một bệnh nhân khác — dấu hiệu nghi trùng người. */
    private void rejectSuspectedDuplicateBhxh(String socialInsuranceNo, Long excludePatientId) {
        if (socialInsuranceNo == null || socialInsuranceNo.isBlank()) {
            return;
        }
        patientDao.findBySocialInsuranceNo(socialInsuranceNo)
                .filter(existing -> excludePatientId == null || !existing.getId().equals(excludePatientId))
                .ifPresent(existing -> {
                    throw new ApiException(HttpStatus.CONFLICT, "PATIENT_SUSPECTED_DUPLICATE",
                            "So BHXH da gan voi benh nhan khac (ma " + existing.getPatientCode()
                                    + ") - nghi trung nguoi");
                });
    }
}
