package com.vrris.pacs.dao;

import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.model.ServiceItem;

import java.util.List;

public interface ServiceItemDao extends BaseDao<ServiceItem, Long> {

    /** Tìm dịch vụ; modality bằng null nghĩa là không lọc theo loại máy. */
    List<ServiceItem> search(Modality modality);
}
