package com.vrris.pacs.service;

import com.vrris.pacs.dto.response.BedResponse;
import com.vrris.pacs.dto.response.RoomResponse;

import java.util.List;

/** Danh mục buồng và giường, dùng cho dropdown chọn "Khoa → Buồng → Giường". */
public interface RoomService {

    /** Buồng đang dùng; lọc theo khoa khi departmentId khác null; availableOnly chỉ lấy buồng còn chỗ. */
    List<RoomResponse> listRooms(Long departmentId, boolean availableOnly);

    /** Giường đang dùng của một buồng; availableOnly chỉ lấy giường trống. Buồng không tồn tại: 404. */
    List<BedResponse> listBeds(Long roomId, boolean availableOnly);
}
