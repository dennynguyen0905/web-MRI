package com.vrris.pacs.model;

import com.vrris.pacs.enums.ConflictResolution;
import com.vrris.pacs.enums.ConflictSource;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.LocalDateTime;

/**
 * Entity của bảng "identity_conflict". Không đổi tên cột hay thêm cột ở đây — muốn đổi schema thì thêm một
 * file migration mới.
 *
 * Các trường enum lưu TÊN hằng vào cột VARCHAR, nên thêm giá trị mới không cần migration.
 *
 * Phần tự PHÁT HIỆN lệch dữ liệu lúc đồng bộ chỉ định từ HIS CHƯA có. Dòng mới được tạo khi tải ảnh DICOM
 * lên mà định danh lệch (StudyImageServiceImpl); entity cũng phục vụ đọc và xử lý các dòng đã có.
 */
@Entity
@Table(name = "identity_conflict")
public class IdentityConflict {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "patient_id")
    private Long patientId;

    @Column(name = "order_id")
    private Long orderId;

    @Column(name = "source", nullable = false)
    @Enumerated(EnumType.STRING)
    private ConflictSource source;

    @Column(name = "field_name", nullable = false)
    private String fieldName;

    @Column(name = "ris_value")
    private String risValue;

    @Column(name = "his_value")
    private String hisValue;

    @Column(name = "detected_at", nullable = false)
    private LocalDateTime detectedAt;

    @Column(name = "resolution", nullable = false)
    @Enumerated(EnumType.STRING)
    private ConflictResolution resolution;

    @Column(name = "resolved_by_user_id")
    private Long resolvedByUserId;

    @Column(name = "resolved_at")
    private LocalDateTime resolvedAt;

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public Long getPatientId() {
        return patientId;
    }

    public void setPatientId(Long patientId) {
        this.patientId = patientId;
    }

    public Long getOrderId() {
        return orderId;
    }

    public void setOrderId(Long orderId) {
        this.orderId = orderId;
    }

    public ConflictSource getSource() {
        return source;
    }

    public void setSource(ConflictSource source) {
        this.source = source;
    }

    public String getFieldName() {
        return fieldName;
    }

    public void setFieldName(String fieldName) {
        this.fieldName = fieldName;
    }

    public String getRisValue() {
        return risValue;
    }

    public void setRisValue(String risValue) {
        this.risValue = risValue;
    }

    public String getHisValue() {
        return hisValue;
    }

    public void setHisValue(String hisValue) {
        this.hisValue = hisValue;
    }

    public LocalDateTime getDetectedAt() {
        return detectedAt;
    }

    public void setDetectedAt(LocalDateTime detectedAt) {
        this.detectedAt = detectedAt;
    }

    public ConflictResolution getResolution() {
        return resolution;
    }

    public void setResolution(ConflictResolution resolution) {
        this.resolution = resolution;
    }

    public Long getResolvedByUserId() {
        return resolvedByUserId;
    }

    public void setResolvedByUserId(Long resolvedByUserId) {
        this.resolvedByUserId = resolvedByUserId;
    }

    public LocalDateTime getResolvedAt() {
        return resolvedAt;
    }

    public void setResolvedAt(LocalDateTime resolvedAt) {
        this.resolvedAt = resolvedAt;
    }
}
