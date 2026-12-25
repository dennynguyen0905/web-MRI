package com.vrris.pacs.service.impl;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.vrris.pacs.audit.Audited;
import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dao.ClinicalSnapshotDao;
import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.DeviceDao;
import com.vrris.pacs.dao.ImagingOrderDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dao.ReportDao;
import com.vrris.pacs.dao.ServiceItemDao;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.dto.response.PrintDocumentResponse;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.enums.PrintSection;
import com.vrris.pacs.enums.ReportStatus;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.ClinicalSnapshot;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Device;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Report;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.model.Study;
import com.vrris.pacs.rule.HospitalTime;
import com.vrris.pacs.rule.PrintDocumentNaming;
import com.vrris.pacs.service.PrintService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;

import static com.vrris.pacs.service.impl.ServiceSupport.currentUser;

@Service
public class PrintServiceImpl implements PrintService {

    private static final Logger log = LoggerFactory.getLogger(PrintServiceImpl.class);

    private final PatientDao patientDao;
    private final StudyDao studyDao;
    private final ImagingOrderDao imagingOrderDao;
    private final ServiceItemDao serviceItemDao;
    private final DeviceDao deviceDao;
    private final DepartmentDao departmentDao;
    private final ReportDao reportDao;
    private final ClinicalSnapshotDao clinicalSnapshotDao;
    private final AppUserDao appUserDao;
    private final PdfPrintRenderer renderer;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    /** Khởi tạo với các DAO cần để gom dữ liệu phiếu in và bộ dựng PDF. */
    public PrintServiceImpl(PatientDao patientDao, StudyDao studyDao, ImagingOrderDao imagingOrderDao,
                            ServiceItemDao serviceItemDao, DeviceDao deviceDao, DepartmentDao departmentDao,
                            ReportDao reportDao, ClinicalSnapshotDao clinicalSnapshotDao, AppUserDao appUserDao,
                            PdfPrintRenderer renderer, ObjectMapper objectMapper, Clock clock) {
        this.patientDao = patientDao;
        this.studyDao = studyDao;
        this.imagingOrderDao = imagingOrderDao;
        this.serviceItemDao = serviceItemDao;
        this.deviceDao = deviceDao;
        this.departmentDao = departmentDao;
        this.reportDao = reportDao;
        this.clinicalSnapshotDao = clinicalSnapshotDao;
        this.appUserDao = appUserDao;
        this.renderer = renderer;
        this.objectMapper = objectMapper;
        this.clock = clock;
    }

    /** Gom dữ liệu theo phần in được yêu cầu rồi dựng ra một file PDF. */
    @Override
    @Transactional
    @Audited(action = AuditAction.PRINT, entityType = AuditEntityType.STUDY, patientIdArg = 0, entityIdArg = 1)
    public PrintDocumentResponse render(Long patientId, Long studyId, PrintSection section) {
        PrintSource source = load(patientId, studyId, List.of(section));
        byte[] pdf = renderer.render(PrintSheetFactory.build(section, source));
        return new PrintDocumentResponse(
                PrintDocumentNaming.fileName(source.patient().getPatientCode(), source.study().getAccessionNumber(),
                        section, HospitalTime.dateOf(source.printedAt())),
                "application/pdf",
                pdf);
    }

    /** Ghi nhận việc người dùng đã in các phần của phiếu; chỉ ghi audit, không trả dữ liệu. */
    @Override
    @Transactional
    @Audited(action = AuditAction.PRINT, entityType = AuditEntityType.STUDY, patientIdArg = 0, entityIdArg = 1)
    public void recordPrintEvent(Long patientId, Long studyId, List<PrintSection> sections) {
        PrintSource source = load(patientId, studyId, sections);
        log.info("Ghi su kien in: benh nhan {}, ca chup {}, cac phan {}",
                source.patient().getPatientCode(), source.study().getAccessionNumber(), sections);
    }

    /**
     * Nạp toàn bộ dữ liệu liên quan cho một lần in và kiểm điều kiện in.
     *
     * Kiểm ca chụp có thuộc đúng bệnh nhân trong đường dẫn, để không ai in được phiếu của người khác
     * bằng cách đoán id ca chụp.
     */
    private PrintSource load(Long patientId, Long studyId, List<PrintSection> sections) {
        Patient patient = patientDao.findById(patientId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "PATIENT_NOT_FOUND", "Khong tim thay benh nhan."));
        Study study = studyDao.findById(studyId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "STUDY_NOT_FOUND", "Khong tim thay ca chup."));
        ImagingOrder order = imagingOrderDao.findById(study.getOrderId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "ORDER_NOT_FOUND", "Khong tim thay chi dinh cua ca chup."));

        if (!order.getPatientId().equals(patientId)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "STUDY_PATIENT_MISMATCH", "Ca chup khong thuoc benh nhan nay.");
        }

        Report report = reportDao.findCurrentByStudyId(studyId).orElse(null);
        if (sections.contains(PrintSection.FUNCTIONAL)) {
            requireApproved(report);
        }

        Instant now = clock.instant();
        return new PrintSource(
                patient, study, order,
                departmentDao.findById(order.getOrderingDepartmentId()).map(Department::getName).orElse(null),
                serviceItemDao.findById(study.getServiceItemId()).map(ServiceItem::getName).orElse(null),
                study.getDeviceId() == null ? null : deviceDao.findById(study.getDeviceId()).map(Device::getName).orElse(null),
                report,
                report == null ? null : appUserDao.findById(report.getCreatedByUserId()).map(AppUser::getFullName).orElse(null),
                clinicalSnapshotDao.findByOrderId(order.getId()).map(this::payloadOf).orElse(null),
                currentUser(appUserDao).map(AppUser::getFullName).filter(name -> !name.isBlank()).orElseGet(ServiceSupport::currentUsername),
                HospitalTime.toInstant(order.getOrderedAt()),
                now);
    }

    /**
     * Chỉ báo cáo hiện hành (version lớn nhất) đã duyệt mới được in. Ca đã duyệt rồi mở lại có bản DRAFT mới là
     * bản hiện hành nên cũng bị chặn, không lấy bản APPROVED cũ để in.
     */
    private static void requireApproved(Report current) {
        if (current == null || current.getStatus() != ReportStatus.APPROVED) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "PRINT_REPORT_NOT_APPROVED",
                    "Báo cáo chưa được duyệt, chưa thể in phần Kết quả chẩn đoán hình ảnh.");
        }
    }

    /** Payload JSON của dữ liệu lâm sàng; JSON lỗi thì trả null. */
    private JsonNode payloadOf(ClinicalSnapshot snapshot) {
        try {
            return objectMapper.readTree(snapshot.getPayload());
        } catch (JsonProcessingException e) {
            log.warn("clinical_snapshot cua chi dinh {} khong phai JSON hop le: {}", snapshot.getOrderId(), e.getMessage());
            return null;
        }
    }
}
