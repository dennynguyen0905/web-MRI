package com.vrris.pacs.model;

import com.vrris.pacs.enums.SnapshotSource;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.LocalDateTime;

/**
 * Entity của bảng "clinical_snapshot". Không đổi tên cột hay thêm cột ở đây — muốn đổi schema thì thêm một
 * file migration mới.
 *
 * Cột payload là JSON và CÓ Ý giữ nguyên dạng chuỗi ở đây: cấu trúc dữ liệu lâm sàng do HIS quyết
 * định, không mô hình hóa thành bảng. Tầng trên tự parse khi cần.
 */
@Entity
@Table(name = "clinical_snapshot")
public class ClinicalSnapshot {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "order_id", nullable = false, unique = true)
    private Long orderId;

    @Column(name = "payload", nullable = false, columnDefinition = "json")
    private String payload;

    @Column(name = "fetched_at", nullable = false)
    private LocalDateTime fetchedAt;

    @Column(name = "source", nullable = false)
    @Enumerated(EnumType.STRING)
    private SnapshotSource source;

    /** Số phiên bản hiện hành (bắt đầu 1, +1 mỗi lần sửa); khớp một dòng trong clinical_snapshot_version. */
    @Column(name = "version_no", nullable = false)
    private int versionNo = 1;

    /** Khóa lạc quan: hai lần sửa đồng thời không cùng ghi được lên một bản ghi. */
    @Version
    @Column(name = "row_version", nullable = false)
    private Long rowVersion;

    /** Lần sửa gần nhất trong RIS; null nếu chưa ai sửa. */
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @Column(name = "updated_by")
    private String updatedBy;

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public Long getOrderId() {
        return orderId;
    }

    public void setOrderId(Long orderId) {
        this.orderId = orderId;
    }

    public String getPayload() {
        return payload;
    }

    public void setPayload(String payload) {
        this.payload = payload;
    }

    public LocalDateTime getFetchedAt() {
        return fetchedAt;
    }

    public void setFetchedAt(LocalDateTime fetchedAt) {
        this.fetchedAt = fetchedAt;
    }

    public SnapshotSource getSource() {
        return source;
    }

    public void setSource(SnapshotSource source) {
        this.source = source;
    }

    public int getVersionNo() {
        return versionNo;
    }

    public void setVersionNo(int versionNo) {
        this.versionNo = versionNo;
    }

    public Long getRowVersion() {
        return rowVersion;
    }

    public LocalDateTime getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(LocalDateTime updatedAt) {
        this.updatedAt = updatedAt;
    }

    public String getUpdatedBy() {
        return updatedBy;
    }

    public void setUpdatedBy(String updatedBy) {
        this.updatedBy = updatedBy;
    }
}
