package com.vrris.pacs.model;

import com.vrris.pacs.enums.OrderSource;
import com.vrris.pacs.enums.PatientClass;
import com.vrris.pacs.enums.SyncStatus;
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
 * Entity của bảng "imaging_order". Không đổi tên cột hay thêm cột ở đây — muốn đổi schema thì thêm một
 * file migration mới.
 *
 * Các trường enum lưu TÊN hằng vào cột VARCHAR, nên thêm giá trị mới không cần migration.
 */
@Entity
@Table(name = "imaging_order")
public class ImagingOrder {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "order_code", nullable = false, unique = true)
    private String orderCode;

    @Column(name = "patient_id", nullable = false)
    private Long patientId;

    @Column(name = "visit_code")
    private String visitCode;

    @Column(name = "source", nullable = false)
    @Enumerated(EnumType.STRING)
    private OrderSource source;

    @Column(name = "his_order_id")
    private String hisOrderId;

    @Column(name = "sync_status", nullable = false)
    @Enumerated(EnumType.STRING)
    private SyncStatus syncStatus;

    @Column(name = "ordering_department_id", nullable = false)
    private Long orderingDepartmentId;

    @Column(name = "ordering_doctor_name")
    private String orderingDoctorName;

    /** Tài khoản bác sĩ chỉ định, dùng cho quy tắc D34; null nếu không xác định được chắc chắn. */
    @Column(name = "ordering_doctor_user_id")
    private Long orderingDoctorUserId;

    @Column(name = "patient_class", nullable = false)
    @Enumerated(EnumType.STRING)
    private PatientClass patientClass;

    @Column(name = "room")
    private String room;

    @Column(name = "bed")
    private String bed;

    @Column(name = "clinical_diagnosis")
    private String clinicalDiagnosis;

    @Column(name = "ordered_at", nullable = false)
    private LocalDateTime orderedAt;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    /** Khóa lạc quan: hai yêu cầu đồng thời không cùng ghi được lên một bản ghi. */
    @Version
    @Column(name = "row_version", nullable = false)
    private Long rowVersion;


    /** Cột kỹ thuật created_at và updated_at: để JPA tự điền khi chưa có giá trị, nên test và seed vẫn
     * đặt được mốc thời gian riêng. */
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

    public String getOrderCode() {
        return orderCode;
    }

    public void setOrderCode(String orderCode) {
        this.orderCode = orderCode;
    }

    public Long getPatientId() {
        return patientId;
    }

    public void setPatientId(Long patientId) {
        this.patientId = patientId;
    }

    public String getVisitCode() {
        return visitCode;
    }

    public void setVisitCode(String visitCode) {
        this.visitCode = visitCode;
    }

    public OrderSource getSource() {
        return source;
    }

    public void setSource(OrderSource source) {
        this.source = source;
    }

    public String getHisOrderId() {
        return hisOrderId;
    }

    public void setHisOrderId(String hisOrderId) {
        this.hisOrderId = hisOrderId;
    }

    public SyncStatus getSyncStatus() {
        return syncStatus;
    }

    public void setSyncStatus(SyncStatus syncStatus) {
        this.syncStatus = syncStatus;
    }

    public Long getOrderingDepartmentId() {
        return orderingDepartmentId;
    }

    public void setOrderingDepartmentId(Long orderingDepartmentId) {
        this.orderingDepartmentId = orderingDepartmentId;
    }

    public String getOrderingDoctorName() {
        return orderingDoctorName;
    }

    public void setOrderingDoctorName(String orderingDoctorName) {
        this.orderingDoctorName = orderingDoctorName;
    }

    public Long getOrderingDoctorUserId() {
        return orderingDoctorUserId;
    }

    public void setOrderingDoctorUserId(Long orderingDoctorUserId) {
        this.orderingDoctorUserId = orderingDoctorUserId;
    }

    public PatientClass getPatientClass() {
        return patientClass;
    }

    public void setPatientClass(PatientClass patientClass) {
        this.patientClass = patientClass;
    }

    public String getRoom() {
        return room;
    }

    public void setRoom(String room) {
        this.room = room;
    }

    public String getBed() {
        return bed;
    }

    public void setBed(String bed) {
        this.bed = bed;
    }

    public String getClinicalDiagnosis() {
        return clinicalDiagnosis;
    }

    public void setClinicalDiagnosis(String clinicalDiagnosis) {
        this.clinicalDiagnosis = clinicalDiagnosis;
    }

    public LocalDateTime getOrderedAt() {
        return orderedAt;
    }

    public void setOrderedAt(LocalDateTime orderedAt) {
        this.orderedAt = orderedAt;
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
