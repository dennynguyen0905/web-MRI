package com.vrris.pacs.dao;

import com.vrris.pacs.model.ImagingOrder;

import java.util.List;
import java.util.Optional;

public interface ImagingOrderDao extends BaseDao<ImagingOrder, Long> {

    Optional<ImagingOrder> findByOrderCode(String orderCode);

    /** Dùng khi cần suy số order_code tiếp theo trong ngày. */
    long countByOrderCodeStartingWith(String prefix);

    SearchResult search(SearchCriteria criteria);

    /**
     * Điều kiện tìm chỉ định; tham số null nghĩa là không lọc theo điều kiện đó.
     *
     * sortField là tên field CỦA ENTITY, ví dụ "orderedAt"; tầng service đã kiểm tra và đổi tên trước
     * khi gọi xuống đây.
     */
    record SearchCriteria(Long patientId, String orderCode, String visitCode,
                           int page, int pageSize, String sortField, boolean ascending) {
    }

    record SearchResult(List<ImagingOrder> items, long total) {
    }
}
