package com.vrris.pacs.dao;

import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.model.ServiceItem;

import java.util.List;
import java.util.Optional;

public interface ServiceItemDao extends BaseDao<ServiceItem, Long> {

    /** Tìm dịch vụ; modality bằng null nghĩa là không lọc theo loại máy. */
    List<ServiceItem> search(Modality modality);

    /** Toàn bộ danh mục dịch vụ (gồm cả dịch vụ tạm ngưng), sắp theo modality rồi mã. */
    List<ServiceItem> findAllOrdered();

    /** Tìm dịch vụ theo mã không phân biệt hoa thường để chặn trùng mã. */
    Optional<ServiceItem> findByCode(String code);
}
