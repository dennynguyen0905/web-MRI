package com.vrris.pacs.dao;

import com.vrris.pacs.model.ClinicalSnapshot;

import java.util.Optional;

public interface ClinicalSnapshotDao extends BaseDao<ClinicalSnapshot, Long> {

    /** Mỗi chỉ định có nhiều nhất một bản dữ liệu lâm sàng. */
    Optional<ClinicalSnapshot> findByOrderId(Long orderId);
}
