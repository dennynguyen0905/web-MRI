package com.vrris.pacs.dao;

import com.vrris.pacs.model.ClinicalSnapshotVersion;

import java.util.List;
import java.util.Optional;

public interface ClinicalSnapshotVersionDao extends BaseDao<ClinicalSnapshotVersion, Long> {

    /** Mọi phiên bản của một snapshot, mới nhất trước. */
    List<ClinicalSnapshotVersion> findBySnapshotId(Long snapshotId);

    Optional<ClinicalSnapshotVersion> findBySnapshotIdAndVersionNo(Long snapshotId, int versionNo);
}
