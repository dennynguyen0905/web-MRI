package com.vrris.pacs.service.impl;

import com.vrris.pacs.audit.AuditContext;
import com.vrris.pacs.audit.Audited;
import com.vrris.pacs.dao.IdentityConflictDao;
import com.vrris.pacs.dao.ImagingOrderDao;
import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.dao.StudyLookupDao;
import com.vrris.pacs.dto.request.ImageUploadFile;
import com.vrris.pacs.dto.response.StudyImageUploadResponse;
import com.vrris.pacs.dto.response.StudyImageUploadResponse.RejectedFile;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.enums.ConflictResolution;
import com.vrris.pacs.enums.ConflictSource;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.integration.PacsGateway;
import com.vrris.pacs.integration.PacsGateway.StoredInstance;
import com.vrris.pacs.integration.PacsGateway.StudyIdentity;
import com.vrris.pacs.integration.PacsRejectedException;
import com.vrris.pacs.model.IdentityConflict;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Study;
import com.vrris.pacs.rule.DicomIdentityMatcher;
import com.vrris.pacs.rule.DicomIdentityMatcher.Mismatch;
import com.vrris.pacs.service.StudyImageService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static com.vrris.pacs.service.impl.StudyServiceSupport.findOrderOrThrow;
import static com.vrris.pacs.service.impl.StudyServiceSupport.findStudyOrThrow;

/**
 * Tải ảnh DICOM của một ca chụp lên PACS qua RIS (doc/07 mục 5.3).
 *
 * RIS không lưu file: mỗi file được đọc từ request rồi chuyển thẳng sang PACS, RIS chỉ ghi lại
 * study_instance_uid. Việc kiểm file DICOM có hợp lệ hay không do PACS làm (RIS không có bộ đọc DICOM).
 */
@Service
public class StudyImageServiceImpl implements StudyImageService {

    private static final Logger log = LoggerFactory.getLogger(StudyImageServiceImpl.class);

    /** Một ảnh DICOM thường dưới vài chục MB; chặn để một file .zip độc hại không làm cạn bộ nhớ. */
    private static final long MAX_ZIP_ENTRY_BYTES = 512L * 1024 * 1024;
    private static final long MAX_ZIP_TOTAL_BYTES = 4L * 1024 * 1024 * 1024;
    private static final int MAX_ZIP_ENTRIES = 50_000;

    private final StudyDao studyDao;
    private final ImagingOrderDao imagingOrderDao;
    private final PatientDao patientDao;
    private final StudyLookupDao studyLookupDao;
    private final IdentityConflictDao identityConflictDao;
    private final PacsGateway pacsGateway;
    private final Clock clock;

    public StudyImageServiceImpl(StudyDao studyDao, ImagingOrderDao imagingOrderDao, PatientDao patientDao,
                                 StudyLookupDao studyLookupDao, IdentityConflictDao identityConflictDao,
                                 PacsGateway pacsGateway, Clock clock) {
        this.studyDao = studyDao;
        this.imagingOrderDao = imagingOrderDao;
        this.patientDao = patientDao;
        this.studyLookupDao = studyLookupDao;
        this.identityConflictDao = identityConflictDao;
        this.pacsGateway = pacsGateway;
        this.clock = clock;
    }

    @Override
    @Transactional
    @Audited(action = AuditAction.UPLOAD_IMAGE, entityType = AuditEntityType.STUDY, entityIdArg = 0)
    public StudyImageUploadResponse upload(Long studyId, List<ImageUploadFile> files, String expectedStudyInstanceUid) {
        Study study = findStudyOrThrow(studyDao, studyId);
        ImagingOrder order = findOrderOrThrow(imagingOrderDao, study.getOrderId());
        AuditContext.recordPatientId(order.getPatientId());
        if (study.getStatus() == StudyStatus.CANCELLED) {
            throw new ApiException(HttpStatus.CONFLICT, "STUDY_CANCELLED", "Ca chup da huy nen khong nhan them anh");
        }
        Patient patient = patientDao.findById(order.getPatientId()).orElse(null);
        if (files == null || files.isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "NO_FILES", "Chua chon file nao de tai len");
        }

        Batch batch = new Batch();
        for (ImageUploadFile file : files) {
            if (isZip(file.filename())) {
                storeZip(file, batch);
            } else {
                storeSingle(file, batch);
            }
        }
        if (batch.byPacsStudy.isEmpty()) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "NO_VALID_DICOM",
                    "Khong co file DICOM hop le nao trong lan tai nay"
                            + (batch.rejected.isEmpty() ? "" : " (" + batch.rejected.size() + " file bi tu choi)"));
        }

        String linkedUid = study.getStudyInstanceUid();
        int received = 0;
        Set<String> series = new LinkedHashSet<>();
        boolean uidChanged = false;
        for (Map.Entry<String, PacsStudyFiles> entry : batch.byPacsStudy.entrySet()) {
            PacsStudyFiles group = entry.getValue();
            StudyIdentity identity = pacsGateway.getStudyIdentity(entry.getKey());
            List<Mismatch> mismatches = DicomIdentityMatcher.compare(
                    study.getAccessionNumber(), patient == null ? null : patient.getPatientCode(), linkedUid,
                    identity.accessionNumber(), identity.patientId(), identity.studyInstanceUid());

            if (mismatches.isEmpty()) {
                if (linkedUid == null && identity.studyInstanceUid() != null) {
                    if (studyLookupDao.existsOtherStudyWithInstanceUid(identity.studyInstanceUid(), study.getId())) {
                        throw new ApiException(HttpStatus.CONFLICT, "STUDY_INSTANCE_UID_DUPLICATE",
                                "study_instance_uid da duoc gan cho mot ca chup khac");
                    }
                    linkedUid = identity.studyInstanceUid();
                    uidChanged = true;
                }
                received += group.filenames.size();
                series.addAll(group.seriesIds);
            } else {
                recordConflicts(order, mismatches);
                String reason = mismatchReason(mismatches);
                group.filenames.forEach(name -> batch.rejected.add(new RejectedFile(name, reason)));
            }
        }

        if (uidChanged) {
            study.setStudyInstanceUid(linkedUid);
            studyDao.save(study);
        }
        if (expectedStudyInstanceUid != null && !expectedStudyInstanceUid.isBlank() && linkedUid != null
                && !expectedStudyInstanceUid.trim().equals(linkedUid)) {
            log.warn("Tai anh ca {}: UID trinh duyet doc duoc khac UID PACS ghi nhan", study.getId());
        }
        return new StudyImageUploadResponse(study.getId(), linkedUid, received, series.size(),
                List.copyOf(series), List.copyOf(batch.rejected), study.getStatus());
    }

    /* --------------------------------------------------------- Đẩy file sang PACS */

    private void storeSingle(ImageUploadFile file, Batch batch) {
        try (InputStream in = file.content().open()) {
            batch.store(file.filename(), pacsGateway.storeInstance(in, file.size()));
        } catch (PacsRejectedException ex) {
            batch.rejected.add(new RejectedFile(file.filename(), ex.getMessage()));
        } catch (IOException ex) {
            batch.rejected.add(new RejectedFile(file.filename(), "Không đọc được file"));
        }
    }

    /** Mở .zip và đẩy từng file bên trong; thư mục và file ẩn của hệ điều hành bị bỏ qua. */
    private void storeZip(ImageUploadFile zip, Batch batch) {
        long total = 0;
        int entries = 0;
        try (ZipInputStream in = new ZipInputStream(zip.content().open())) {
            ZipEntry entry;
            while ((entry = in.getNextEntry()) != null) {
                if (entry.isDirectory() || isOsMetadata(entry.getName())) {
                    continue;
                }
                if (++entries > MAX_ZIP_ENTRIES) {
                    batch.rejected.add(new RejectedFile(zip.filename(), "File nén có quá nhiều file bên trong"));
                    return;
                }
                String display = zip.filename() + "/" + entry.getName();
                byte[] bytes = readEntry(in, MAX_ZIP_ENTRY_BYTES, MAX_ZIP_TOTAL_BYTES - total);
                if (bytes == null) {
                    batch.rejected.add(new RejectedFile(display, "File trong file nén quá lớn"));
                    continue;
                }
                total += bytes.length;
                try {
                    batch.store(display, pacsGateway.storeInstance(new ByteArrayInputStream(bytes), bytes.length));
                } catch (PacsRejectedException ex) {
                    batch.rejected.add(new RejectedFile(display, ex.getMessage()));
                }
            }
        } catch (IOException ex) {
            batch.rejected.add(new RejectedFile(zip.filename(), "Không đọc được file nén"));
        }
    }

    /** Đọc hết một entry; trả null nếu vượt giới hạn (đã đọc bỏ phần còn lại để sang được entry sau). */
    private static byte[] readEntry(ZipInputStream in, long maxEntry, long maxRemaining) throws IOException {
        long limit = Math.min(maxEntry, maxRemaining);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[64 * 1024];
        long read = 0;
        boolean tooLarge = false;
        int n;
        while ((n = in.read(buffer)) != -1) {
            read += n;
            if (read > limit) {
                tooLarge = true;
                out = null;
                // Tiếp tục đọc bỏ để ZipInputStream đứng đúng chỗ, nhưng không giữ dữ liệu.
            }
            if (out != null) {
                out.write(buffer, 0, n);
            }
        }
        return tooLarge ? null : out.toByteArray();
    }

    /* ------------------------------------------------------------ Lệch định danh */

    private void recordConflicts(ImagingOrder order, List<Mismatch> mismatches) {
        for (Mismatch m : mismatches) {
            if (identityConflictDao.existsPending(order.getId(), ConflictSource.MANUAL, m.fieldName(),
                    m.risValue(), m.fileValue())) {
                continue;
            }
            IdentityConflict conflict = new IdentityConflict();
            conflict.setPatientId(order.getPatientId());
            conflict.setOrderId(order.getId());
            conflict.setSource(ConflictSource.MANUAL);
            conflict.setFieldName(m.fieldName());
            conflict.setRisValue(m.risValue());
            conflict.setHisValue(m.fileValue());
            conflict.setDetectedAt(LocalDateTime.now(clock));
            conflict.setResolution(ConflictResolution.PENDING);
            identityConflictDao.save(conflict);
        }
    }

    private static String mismatchReason(List<Mismatch> mismatches) {
        String detail = mismatches.stream()
                .map(m -> fieldLabel(m.fieldName()) + ": ca chụp \"" + m.risValue() + "\", file \"" + m.fileValue() + "\"")
                .collect(Collectors.joining("; "));
        return "Lệch định danh với ca chụp (" + detail + "). Ảnh đã vào PACS nhưng chưa gắn với ca này; "
                + "đã ghi vào danh sách lệch dữ liệu.";
    }

    private static String fieldLabel(String fieldName) {
        return switch (fieldName) {
            case DicomIdentityMatcher.FIELD_ACCESSION_NUMBER -> "Accession Number";
            case DicomIdentityMatcher.FIELD_PATIENT_CODE -> "Mã bệnh nhân (PatientID)";
            case DicomIdentityMatcher.FIELD_STUDY_INSTANCE_UID -> "StudyInstanceUID";
            default -> fieldName;
        };
    }

    /* ------------------------------------------------------------------ Tiện ích */

    private static boolean isZip(String filename) {
        return filename != null && filename.toLowerCase(Locale.ROOT).endsWith(".zip");
    }

    private static boolean isOsMetadata(String entryName) {
        String normalized = entryName.replace('\\', '/');
        String base = normalized.substring(normalized.lastIndexOf('/') + 1);
        return normalized.startsWith("__MACOSX/") || normalized.contains("/__MACOSX/") || base.startsWith(".")
                || "Thumbs.db".equalsIgnoreCase(base) || "DICOMDIR".equals(base);
    }

    /** Các file đã vào PACS của một study, theo id study nội bộ của PACS. */
    private static final class PacsStudyFiles {
        final List<String> filenames = new ArrayList<>();
        final Set<String> seriesIds = new LinkedHashSet<>();
    }

    /** Trạng thái tích lũy của một lần tải. */
    private static final class Batch {
        final Map<String, PacsStudyFiles> byPacsStudy = new LinkedHashMap<>();
        final List<RejectedFile> rejected = new ArrayList<>();

        void store(String filename, StoredInstance stored) {
            PacsStudyFiles group = byPacsStudy.computeIfAbsent(stored.pacsStudyId(), k -> new PacsStudyFiles());
            group.filenames.add(filename);
            if (stored.pacsSeriesId() != null) {
                group.seriesIds.add(stored.pacsSeriesId());
            }
        }
    }
}
