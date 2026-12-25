package com.vrris.pacs.service.impl;

import com.vrris.pacs.audit.AuditContext;
import com.vrris.pacs.audit.Audited;
import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dao.ImagingOrderDao;
import com.vrris.pacs.dao.ReportDao;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.dto.request.ReportWriteRequest;
import com.vrris.pacs.dto.response.ReportResponse;
import com.vrris.pacs.dto.response.UserRef;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.enums.ReportStatus;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.mapper.ReportMapper;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Report;
import com.vrris.pacs.model.Study;
import com.vrris.pacs.service.ReportService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static com.vrris.pacs.service.impl.ServiceSupport.currentUser;

/** Đọc và lưu báo cáo kết quả của một ca chụp. */
@Service
public class ReportServiceImpl implements ReportService {

    private static final Set<ReportStatus> EDITABLE_REPORT_STATUSES =
            EnumSet.of(ReportStatus.DRAFT, ReportStatus.RETURNED);

    private final ReportDao reportDao;
    private final StudyDao studyDao;
    private final ImagingOrderDao imagingOrderDao;
    private final AppUserDao appUserDao;
    private final ReportMapper reportMapper;

    /** Khởi tạo với các DAO liên quan và mapper của báo cáo. */
    public ReportServiceImpl(ReportDao reportDao, StudyDao studyDao, ImagingOrderDao imagingOrderDao,
                              AppUserDao appUserDao, ReportMapper reportMapper) {
        this.reportDao = reportDao;
        this.studyDao = studyDao;
        this.imagingOrderDao = imagingOrderDao;
        this.appUserDao = appUserDao;
        this.reportMapper = reportMapper;
    }

    /**
     * Toàn bộ các phiên bản báo cáo của một ca chụp.
     *
     * Audit ghi theo đối tượng STUDY với entity_id là id ca chụp: đọc nhiều phiên bản thì không có một
     * report.id duy nhất để làm entity_id, và entity_id luôn phải là id của đúng loại entity_type.
     */
    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.STUDY, entityIdArg = 0)
    public List<ReportResponse> listVersions(Long studyId) {
        Study study = findStudyOrThrow(studyId);
        AuditContext.recordPatientId(resolvePatientId(study));
        return reportDao.findAllByStudyId(studyId).stream().map(reportMapper::toResponse).toList();
    }

    /** Phiên bản báo cáo hiện hành. Audit ghi theo đối tượng REPORT với entity_id là id báo cáo. */
    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.REPORT)
    public ReportResponse getCurrent(Long studyId) {
        Study study = findStudyOrThrow(studyId);
        Report current = findCurrentOrThrow(studyId);
        AuditContext.recordPatientId(resolvePatientId(study));
        AuditContext.recordEntityId(current.getId());
        UserRef creator = appUserDao.findById(current.getCreatedByUserId())
                .map(u -> new UserRef(u.getId(), u.getUsername(), u.getFullName()))
                .orElse(null);
        return reportMapper.toResponse(current, creator);
    }

    /**
     * Lưu nội dung báo cáo hiện hành.
     *
     * Chỉ cho phép khi người gọi đang giữ ca, ca ở trạng thái READING và bản hiện hành còn được sửa.
     * Ghi lại giá trị trước và sau vào audit_log.
     */
    @Override
    @Transactional
    @Audited(action = AuditAction.UPDATE, entityType = AuditEntityType.REPORT)
    public ReportResponse updateCurrent(Long studyId, ReportWriteRequest request) {
        Study study = findStudyOrThrow(studyId);
        Report current = findCurrentOrThrow(studyId);

        Long callerId = currentUser(appUserDao).map(AppUser::getId).orElse(null);
        if (callerId == null || study.getReadingUserId() == null || !study.getReadingUserId().equals(callerId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "REPORT_NOT_HOLDER",
                    "Chi nguoi dang giu ca (dang doc, da mo UNREAD -> READING) duoc luu bao cao");
        }
        if (StudyStatus.READING != study.getStatus()) {
            throw new ApiException(HttpStatus.CONFLICT, "STUDY_NOT_READING",
                    "Ca chup khong o trang thai READING");
        }
        if (!EDITABLE_REPORT_STATUSES.contains(current.getStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, "REPORT_NOT_DRAFT",
                    "Bao cao hien hanh khong con la DRAFT hoac RETURNED - version moi duoc tao khi chuyen trang thai, "
                            + "khong qua endpoint nay");
        }

        Map<String, Object> before = snapshot(current);

        current.setTechnique(request.technique());
        current.setFindings(request.findings());
        current.setDiagnosis(request.diagnosis());
        current.setConclusion(request.conclusion());
        current.setRecommendation(request.recommendation());
        Report saved = reportDao.save(current);

        AuditContext.recordEntityId(saved.getId());
        AuditContext.recordPatientId(resolvePatientId(study));
        AuditContext.recordBefore(before);
        AuditContext.recordAfter(snapshot(saved));

        return reportMapper.toResponse(saved);
    }

    /** Tìm ca chụp theo id; không có thì trả 404. */
    private Study findStudyOrThrow(Long studyId) {
        return studyDao.findById(studyId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "STUDY_NOT_FOUND",
                        "Khong tim thay ca chup id=" + studyId));
    }

    /** Tìm báo cáo hiện hành của một ca; ca chưa có báo cáo nào thì trả 404. */
    private Report findCurrentOrThrow(Long studyId) {
        return reportDao.findCurrentByStudyId(studyId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "REPORT_NOT_FOUND",
                        "Ca chup id=" + studyId + " chua co bao cao"));
    }

    /** Suy id bệnh nhân của một ca chụp qua chỉ định của nó. */
    private Long resolvePatientId(Study study) {
        return imagingOrderDao.findById(study.getOrderId())
                .map(ImagingOrder::getPatientId)
                .orElse(null);
    }

    /** Chụp lại các trường nội dung của báo cáo, dùng làm giá trị trước/sau khi ghi audit_log. */
    private Map<String, Object> snapshot(Report report) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("status", report.getStatus());
        map.put("technique", report.getTechnique());
        map.put("findings", report.getFindings());
        map.put("diagnosis", report.getDiagnosis());
        map.put("conclusion", report.getConclusion());
        map.put("recommendation", report.getRecommendation());
        return map;
    }
}
