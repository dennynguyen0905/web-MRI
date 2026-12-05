package com.vrris.pacs.dao;

import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.model.Device;

import java.util.List;

public interface DeviceDao extends BaseDao<Device, Long> {

    /** Tìm máy chụp; tham số null nghĩa là không lọc theo điều kiện tương ứng. */
    List<Device> search(Long departmentId, Modality modality);
}
