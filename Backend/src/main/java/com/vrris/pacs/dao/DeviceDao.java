package com.vrris.pacs.dao;

import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.model.Device;

import java.util.List;
import java.util.Optional;

public interface DeviceDao extends BaseDao<Device, Long> {

    /** Tìm máy chụp; tham số null nghĩa là không lọc theo điều kiện tương ứng. */
    List<Device> search(Long departmentId, Modality modality);

    /** Toàn bộ máy chụp (gồm cả máy đang bảo trì), sắp theo khoa rồi mã máy. */
    List<Device> findAllOrdered();

    /** Tìm máy chụp theo mã không phân biệt hoa thường để chặn trùng mã. */
    Optional<Device> findByCode(String code);
}
