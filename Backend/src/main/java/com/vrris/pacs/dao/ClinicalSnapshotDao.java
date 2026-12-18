package com.vrris.pacs.dao;

import com.vrris.pacs.model.ClinicalSnapshot;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ClinicalSnapshotDao extends BaseDao<ClinicalSnapshot, Long> {

    /** Mỗi chỉ định có nhiều nhất một bản dữ liệu lâm sàng. */
    Optional<ClinicalSnapshot> findByOrderId(Long orderId);

    /** Dữ liệu lâm sàng của nhiều chỉ định trong MỘT truy vấn; danh sách rỗng thì không truy vấn. */
    List<ClinicalSnapshot> findByOrderIds(Collection<Long> orderIds);
}
