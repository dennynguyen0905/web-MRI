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

import java.time.LocalDateTime;

/**
 * Entity của bảng "clinical_snapshot_version" (V15): một phiên bản đã lưu của dữ liệu lâm sàng.
 *
 * Mỗi dòng giữ TOÀN BỘ payload của phiên bản đó (dạng chuỗi JSON, như clinical_snapshot.payload) để xem lại và
 * khôi phục. Không sửa dòng đã ghi — mỗi lần sửa thêm một dòng mới. Muốn đổi schema thì thêm file migration mới.
 */
@Entity
@Table(name = "clinical_snapshot_version")
public class ClinicalSnapshotVersion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "snapshot_id", nullable = false)
    private Long snapshotId;

    @Column(name = "version_no", nullable = false)
    private int versionNo;

    @Column(name = "payload", nullable = false, columnDefinition = "json")
    private String payload;

    @Column(name = "source", nullable = false)
    @Enumerated(EnumType.STRING)
    private SnapshotSource source;

    @Column(name = "edited_at", nullable = false)
    private LocalDateTime editedAt;

    /** Username người sửa; null với bản gốc nạp sẵn. */
    @Column(name = "edited_by")
    private String editedBy;

    @Column(name = "change_note")
    private String changeNote;

    public Long getId() {
        return id;
    }

    public Long getSnapshotId() {
        return snapshotId;
    }

    public void setSnapshotId(Long snapshotId) {
        this.snapshotId = snapshotId;
    }

    public int getVersionNo() {
        return versionNo;
    }

    public void setVersionNo(int versionNo) {
        this.versionNo = versionNo;
    }

    public String getPayload() {
        return payload;
    }

    public void setPayload(String payload) {
        this.payload = payload;
    }

    public SnapshotSource getSource() {
        return source;
    }

    public void setSource(SnapshotSource source) {
        this.source = source;
    }

    public LocalDateTime getEditedAt() {
        return editedAt;
    }

    public void setEditedAt(LocalDateTime editedAt) {
        this.editedAt = editedAt;
    }

    public String getEditedBy() {
        return editedBy;
    }

    public void setEditedBy(String editedBy) {
        this.editedBy = editedBy;
    }

    public String getChangeNote() {
        return changeNote;
    }

    public void setChangeNote(String changeNote) {
        this.changeNote = changeNote;
    }
}
