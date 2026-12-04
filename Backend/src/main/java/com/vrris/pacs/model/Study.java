package com.vrris.pacs.model;

import com.vrris.pacs.enums.StudyStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.LocalDateTime;

/**
 * Mapping dung bang "study" trong database/migrations/V3__patient_order_study.sql.
 * KHONG doi ten cot / them cot o day - muon doi schema phai them migration V8+ (database/README.md).
 *
 * status la enums.StudyStatus, luu ten (name()) vao cot VARCHAR qua @Enumerated(EnumType.STRING) - CSDL khong doi, khong can migration.
 *
 * performed_by_user_id/reading_user_id/approving_user_id la FK toi app_user - bang/entity do CHUA
 * co trong codebase nay (chi moi patient/imaging_order/study theo pham vi lan nay). Giu nguyen la
 * Long thuan (giong cach model.Device giu department_id la Long, khong @ManyToOne) - dto/response
 * tra ve id tho, KHONG join ra UserRef nhu schema "Study" day du trong doc/api/openapi.yaml -
 * lam sau khi co model.AppUser.
 */
@Entity
@Table(name = "study")
public class Study {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "accession_number", nullable = false, unique = true)
    private String accessionNumber;

    @Column(name = "order_id", nullable = false)
    private Long orderId;

    @Column(name = "service_item_id", nullable = false)
    private Long serviceItemId;

    @Column(name = "device_id")
    private Long deviceId;

    @Column(name = "status", nullable = false)
    @Enumerated(EnumType.STRING)
    private StudyStatus status;

    @Column(name = "study_instance_uid", unique = true)
    private String studyInstanceUid;

    @Column(name = "scheduled_at", nullable = false)
    private LocalDateTime scheduledAt;

    @Column(name = "started_at")
    private LocalDateTime startedAt;

    @Column(name = "completed_at")
    private LocalDateTime completedAt;

    @Column(name = "due_at")
    private LocalDateTime dueAt;

    @Column(name = "performed_by_user_id")
    private Long performedByUserId;

    @Column(name = "reading_user_id")
    private Long readingUserId;

    @Column(name = "approving_user_id")
    private Long approvingUserId;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    /** Khoa lac quan (V9, cot row_version) - hai yeu cau dong thoi khong cung ghi duoc (doc/03 muc 2.4 dieu 5). */
    @Version
    @Column(name = "row_version", nullable = false)
    private Long rowVersion;


    /**
     * created_at/updated_at la cot ky thuat - de JPA tu dien thay vi moi service tu goi
     * setCreatedAt/setUpdatedAt (quen mot cho la du lieu thieu). Chi dien created_at khi con null
     * nen test/seed van dat duoc moc thoi gian rieng de kiem sap xep theo created_at.
     */
    @PrePersist
    void onPersist() {
        LocalDateTime now = LocalDateTime.now();
        if (createdAt == null) {
            createdAt = now;
        }
        if (updatedAt == null) {
            updatedAt = now;
        }
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = LocalDateTime.now();
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getAccessionNumber() {
        return accessionNumber;
    }

    public void setAccessionNumber(String accessionNumber) {
        this.accessionNumber = accessionNumber;
    }

    public Long getOrderId() {
        return orderId;
    }

    public void setOrderId(Long orderId) {
        this.orderId = orderId;
    }

    public Long getServiceItemId() {
        return serviceItemId;
    }

    public void setServiceItemId(Long serviceItemId) {
        this.serviceItemId = serviceItemId;
    }

    public Long getDeviceId() {
        return deviceId;
    }

    public void setDeviceId(Long deviceId) {
        this.deviceId = deviceId;
    }

    public StudyStatus getStatus() {
        return status;
    }

    public void setStatus(StudyStatus status) {
        this.status = status;
    }

    public String getStudyInstanceUid() {
        return studyInstanceUid;
    }

    public void setStudyInstanceUid(String studyInstanceUid) {
        this.studyInstanceUid = studyInstanceUid;
    }

    public LocalDateTime getScheduledAt() {
        return scheduledAt;
    }

    public void setScheduledAt(LocalDateTime scheduledAt) {
        this.scheduledAt = scheduledAt;
    }

    public LocalDateTime getStartedAt() {
        return startedAt;
    }

    public void setStartedAt(LocalDateTime startedAt) {
        this.startedAt = startedAt;
    }

    public LocalDateTime getCompletedAt() {
        return completedAt;
    }

    public void setCompletedAt(LocalDateTime completedAt) {
        this.completedAt = completedAt;
    }

    public LocalDateTime getDueAt() {
        return dueAt;
    }

    public void setDueAt(LocalDateTime dueAt) {
        this.dueAt = dueAt;
    }

    public Long getPerformedByUserId() {
        return performedByUserId;
    }

    public void setPerformedByUserId(Long performedByUserId) {
        this.performedByUserId = performedByUserId;
    }

    public Long getReadingUserId() {
        return readingUserId;
    }

    public void setReadingUserId(Long readingUserId) {
        this.readingUserId = readingUserId;
    }

    public Long getApprovingUserId() {
        return approvingUserId;
    }

    public void setApprovingUserId(Long approvingUserId) {
        this.approvingUserId = approvingUserId;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(LocalDateTime createdAt) {
        this.createdAt = createdAt;
    }

    public LocalDateTime getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(LocalDateTime updatedAt) {
        this.updatedAt = updatedAt;
    }

    public Long getRowVersion() {
        return rowVersion;
    }

    public void setRowVersion(Long rowVersion) {
        this.rowVersion = rowVersion;
    }
}
