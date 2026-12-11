package com.vrris.pacs.service.impl;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.vrris.pacs.audit.AuditContext;
import com.vrris.pacs.audit.Audited;
import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dao.ClinicalSnapshotDao;
import com.vrris.pacs.dao.ClinicalSnapshotVersionDao;
import com.vrris.pacs.dao.ImagingOrderDao;
import com.vrris.pacs.dto.request.ClinicalSnapshotUpdateRequest;
import com.vrris.pacs.dto.response.ClinicalSnapshotResponse;
import com.vrris.pacs.dto.response.ClinicalSnapshotVersionResponse;
import com.vrris.pacs.dto.response.ClinicalSnapshotVersionSummaryResponse;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.enums.SnapshotSource;
import com.vrris.pacs.enums.UserRole;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.ClinicalSnapshot;
import com.vrris.pacs.model.ClinicalSnapshotVersion;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.service.ClinicalSnapshotService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static com.vrris.pacs.service.impl.ServiceSupport.currentAuth;
import static com.vrris.pacs.service.impl.ServiceSupport.currentUser;
import static com.vrris.pacs.service.impl.ServiceSupport.currentUsername;
import static com.vrris.pacs.service.impl.ServiceSupport.hasAuthority;

@Service
public class ClinicalSnapshotServiceImpl implements ClinicalSnapshotService {

    private static final String BASELINE_NOTE = "Bản gốc";

    private final ImagingOrderDao imagingOrderDao;
    private final ClinicalSnapshotDao snapshotDao;
    private final ClinicalSnapshotVersionDao versionDao;
    private final AppUserDao appUserDao;
    private final ObjectMapper objectMapper;

    public ClinicalSnapshotServiceImpl(ImagingOrderDao imagingOrderDao, ClinicalSnapshotDao snapshotDao,
                                       ClinicalSnapshotVersionDao versionDao, AppUserDao appUserDao,
                                       ObjectMapper objectMapper) {
        this.imagingOrderDao = imagingOrderDao;
        this.snapshotDao = snapshotDao;
        this.versionDao = versionDao;
        this.appUserDao = appUserDao;
        this.objectMapper = objectMapper;
    }

    @Override
    @Transactional
    @Audited(action = AuditAction.UPDATE, entityType = AuditEntityType.CLINICAL_SNAPSHOT, entityIdArg = 0)
    public ClinicalSnapshotResponse update(Long orderId, ClinicalSnapshotUpdateRequest request) {
        ImagingOrder order = findOrderOrThrow(orderId);
        // Sửa thông tin lâm sàng của bệnh nhân: audit_log.patient_id bắt buộc phải có.
        AuditContext.recordPatientId(order.getPatientId());
        enforceClinicianScope(order);

        LocalDateTime now = LocalDateTime.now();
        String actor = currentUsername();
        String note = blankToNull(request.changeNote());
        ClinicalSnapshot existing = snapshotDao.findByOrderId(orderId).orElse(null);

        ClinicalSnapshot snapshot;
        if (existing == null) {
            if (request.baseVersion() != 0) {
                throw versionConflict("Chi dinh id=" + orderId + " chua co du lieu lam sang; base_version phai la 0.");
            }
            snapshot = new ClinicalSnapshot();
            snapshot.setOrderId(orderId);
            snapshot.setFetchedAt(now);
            snapshot.setVersionNo(1);
        } else {
            if (request.baseVersion() != existing.getVersionNo()) {
                throw versionConflict("Du lieu lam sang da o phien ban " + existing.getVersionNo()
                        + ", ban dang sua phien ban " + request.baseVersion() + ". Hay tai lai roi sua tiep.");
            }
            ensureVersionRecorded(existing);
            snapshot = existing;
            snapshot.setVersionNo(existing.getVersionNo() + 1);
            Map<String, Object> before = new LinkedHashMap<>();
            before.put("version_no", existing.getVersionNo());
            before.put("source", existing.getSource().name());
            AuditContext.recordBefore(before);
        }

        ObjectNode payload = existing == null ? objectMapper.createObjectNode() : readPayloadObject(existing);
        applyEdits(payload, request);
        snapshot.setPayload(writePayload(payload));
        snapshot.setSource(SnapshotSource.MANUAL);
        snapshot.setUpdatedAt(now);
        snapshot.setUpdatedBy(actor);
        snapshot = snapshotDao.save(snapshot);

        ClinicalSnapshotVersion version = new ClinicalSnapshotVersion();
        version.setSnapshotId(snapshot.getId());
        version.setVersionNo(snapshot.getVersionNo());
        version.setPayload(snapshot.getPayload());
        version.setSource(SnapshotSource.MANUAL);
        version.setEditedAt(now);
        version.setEditedBy(actor);
        version.setChangeNote(note);
        versionDao.save(version);

        Map<String, Object> after = new LinkedHashMap<>();
        after.put("version_no", snapshot.getVersionNo());
        after.put("source", SnapshotSource.MANUAL.name());
        if (note != null) {
            after.put("change_note", note);
        }
        AuditContext.recordAfter(after);

        return new ClinicalSnapshotResponse(snapshot.getOrderId(), snapshot.getSource(), snapshot.getFetchedAt(),
                payload, snapshot.getVersionNo(), snapshot.getUpdatedAt(), snapshot.getUpdatedBy());
    }

    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.CLINICAL_SNAPSHOT, entityIdArg = 0)
    public List<ClinicalSnapshotVersionSummaryResponse> listVersions(Long orderId) {
        ClinicalSnapshot snapshot = loadSnapshotForRead(orderId);
        List<ClinicalSnapshotVersion> rows = versionDao.findBySnapshotId(snapshot.getId());
        if (rows.isEmpty()) {
            // Snapshot chưa có dòng phiên bản nào (tạo ngoài luồng sửa): coi hiện hành là phiên bản duy nhất.
            return List.of(new ClinicalSnapshotVersionSummaryResponse(snapshot.getVersionNo(), snapshot.getSource(),
                    snapshot.getFetchedAt(), snapshot.getUpdatedBy(), BASELINE_NOTE, true));
        }
        return rows.stream()
                .map(v -> new ClinicalSnapshotVersionSummaryResponse(v.getVersionNo(), v.getSource(), v.getEditedAt(),
                        v.getEditedBy(), v.getChangeNote(), v.getVersionNo() == snapshot.getVersionNo()))
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    @Audited(action = AuditAction.READ, entityType = AuditEntityType.CLINICAL_SNAPSHOT, entityIdArg = 0)
    public ClinicalSnapshotVersionResponse getVersion(Long orderId, int versionNo) {
        ClinicalSnapshot snapshot = loadSnapshotForRead(orderId);
        ClinicalSnapshotVersion row = versionDao.findBySnapshotIdAndVersionNo(snapshot.getId(), versionNo).orElse(null);
        if (row == null) {
            if (versionNo == snapshot.getVersionNo()) {
                return new ClinicalSnapshotVersionResponse(orderId, versionNo, snapshot.getSource(),
                        snapshot.getFetchedAt(), snapshot.getUpdatedBy(), BASELINE_NOTE, true, readPayload(snapshot));
            }
            throw new ApiException(HttpStatus.NOT_FOUND, "CLINICAL_SNAPSHOT_VERSION_NOT_FOUND",
                    "Chi dinh id=" + orderId + " khong co phien ban lam sang so " + versionNo);
        }
        return new ClinicalSnapshotVersionResponse(orderId, row.getVersionNo(), row.getSource(), row.getEditedAt(),
                row.getEditedBy(), row.getChangeNote(), row.getVersionNo() == snapshot.getVersionNo(),
                parse(row.getPayload(), orderId));
    }

    /* ------------------------------------------------------------------ nội bộ */

    /** Tìm snapshot để đọc lịch sử; kiểm phạm vi CLINICIAN và khai báo patient_id cho audit. */
    private ClinicalSnapshot loadSnapshotForRead(Long orderId) {
        ImagingOrder order = findOrderOrThrow(orderId);
        AuditContext.recordPatientId(order.getPatientId());
        enforceClinicianScope(order);
        return snapshotDao.findByOrderId(orderId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "CLINICAL_SNAPSHOT_NOT_FOUND",
                        "Chi dinh id=" + orderId + " chua co du lieu lam sang."));
    }

    /** Bảo đảm phiên bản hiện hành (trước khi sửa) đã có dòng trong clinical_snapshot_version. */
    private void ensureVersionRecorded(ClinicalSnapshot snapshot) {
        if (versionDao.findBySnapshotIdAndVersionNo(snapshot.getId(), snapshot.getVersionNo()).isPresent()) {
            return;
        }
        ClinicalSnapshotVersion baseline = new ClinicalSnapshotVersion();
        baseline.setSnapshotId(snapshot.getId());
        baseline.setVersionNo(snapshot.getVersionNo());
        baseline.setPayload(snapshot.getPayload());
        baseline.setSource(snapshot.getSource());
        baseline.setEditedAt(snapshot.getUpdatedAt() != null ? snapshot.getUpdatedAt() : snapshot.getFetchedAt());
        baseline.setEditedBy(snapshot.getUpdatedBy());
        baseline.setChangeNote(BASELINE_NOTE);
        versionDao.save(baseline);
    }

    /**
     * Ghi bốn phần sửa được vào payload, giữ nguyên mọi khóa khác (đặc biệt "functional"). Khóa nào chưa có thì
     * tạo, để payload luôn đủ năm phần như dữ liệu nạp sẵn.
     */
    private void applyEdits(ObjectNode payload, ClinicalSnapshotUpdateRequest request) {
        ObjectNode overview = objectMapper.createObjectNode();
        request.overview().forEach((key, value) -> {
            String k = key.trim();
            String v = value == null ? "" : value.trim();
            if (!k.isEmpty() && !v.isEmpty()) {
                overview.put(k, v);
            }
        });
        payload.set("overview", overview);

        ArrayNode labs = objectMapper.createArrayNode();
        int stt = 1;
        for (ClinicalSnapshotUpdateRequest.LabItem lab : request.labs()) {
            ObjectNode node = labs.addObject();
            node.put("stt", stt++);
            node.put("ten", lab.ten().trim());
            node.put("trang_thai", lab.trangThai().trim());
        }
        payload.set("labs", labs);

        ArrayNode drugs = objectMapper.createArrayNode();
        for (ClinicalSnapshotUpdateRequest.DrugItem drug : request.drugs()) {
            ObjectNode node = drugs.addObject();
            node.put("ten", drug.ten().trim());
            node.put("so_luong", drug.soLuong());
            node.put("don_vi", drug.donVi().trim());
        }
        payload.set("drugs", drugs);

        ArrayNode surgery = objectMapper.createArrayNode();
        for (ClinicalSnapshotUpdateRequest.SurgeryItem item : request.surgery()) {
            ObjectNode node = surgery.addObject();
            node.put("ten", item.ten().trim());
            if (item.ngay() != null) {
                node.put("ngay", item.ngay().toString());
            }
            String note = blankToNull(item.ghiChu());
            if (note != null) {
                node.put("ghi_chu", note);
            }
        }
        payload.set("surgery", surgery);

        if (!payload.has("functional")) {
            payload.set("functional", objectMapper.createArrayNode());
        }
    }

    private ImagingOrder findOrderOrThrow(Long id) {
        return imagingOrderDao.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "IMAGING_ORDER_NOT_FOUND",
                        "Khong tim thay chi dinh id=" + id));
    }

    /**
     * CLINICIAN chỉ đụng được chỉ định do chính mình chỉ định (D34, cùng quy tắc với đọc snapshot ở
     * ImagingOrderServiceImpl); không khớp thì 403. Các vai trò khác không bị chặn ở đây — quyền sửa
     * theo vai trò do @PreAuthorize ở controller quyết định (chỉ CLINICIAN, ADMIN không sửa từ 2026-12-11).
     */
    private void enforceClinicianScope(ImagingOrder order) {
        if (!hasAuthority(currentAuth(), UserRole.CLINICIAN.authority())) {
            return;
        }
        String fullName = currentUser(appUserDao).map(AppUser::getFullName).orElse(null);
        if (fullName == null || !fullName.equals(order.getOrderingDoctorName())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Chi dinh id=" + order.getId() + " khong thuoc pham vi cua CLINICIAN dang dang nhap.");
        }
    }

    private static ApiException versionConflict(String message) {
        return new ApiException(HttpStatus.CONFLICT, "CLINICAL_SNAPSHOT_VERSION_CONFLICT", message);
    }

    private ObjectNode readPayloadObject(ClinicalSnapshot snapshot) {
        JsonNode node = readPayload(snapshot);
        if (!(node instanceof ObjectNode object)) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR",
                    "clinical_snapshot cua chi dinh id=" + snapshot.getOrderId() + " khong phai JSON object.");
        }
        return object;
    }

    private JsonNode readPayload(ClinicalSnapshot snapshot) {
        return parse(snapshot.getPayload(), snapshot.getOrderId());
    }

    private JsonNode parse(String json, Long orderId) {
        try {
            return objectMapper.readTree(json);
        } catch (JsonProcessingException e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR",
                    "Du lieu lam sang cua chi dinh id=" + orderId + " khong phai JSON hop le.");
        }
    }

    private String writePayload(ObjectNode payload) {
        try {
            return objectMapper.writeValueAsString(payload);
        } catch (JsonProcessingException e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR",
                    "Khong ghi duoc du lieu lam sang thanh JSON.");
        }
    }

    private static String blankToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
