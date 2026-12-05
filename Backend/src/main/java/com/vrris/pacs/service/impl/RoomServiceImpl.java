package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.BedDao;
import com.vrris.pacs.dao.RoomDao;
import com.vrris.pacs.dto.response.BedResponse;
import com.vrris.pacs.dto.response.RoomResponse;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.mapper.BedMapper;
import com.vrris.pacs.mapper.RoomMapper;
import com.vrris.pacs.model.Room;
import com.vrris.pacs.service.RoomService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Danh mục buồng và giường.
 *
 * Đây là dữ liệu tham chiếu, không phải dữ liệu bệnh nhân, nên KHÔNG ghi audit_log.
 */
@Service
public class RoomServiceImpl implements RoomService {

    private final RoomDao roomDao;
    private final BedDao bedDao;
    private final RoomMapper roomMapper;
    private final BedMapper bedMapper;

    /** Khởi tạo với DAO và mapper của buồng, giường. */
    public RoomServiceImpl(RoomDao roomDao, BedDao bedDao, RoomMapper roomMapper, BedMapper bedMapper) {
        this.roomDao = roomDao;
        this.bedDao = bedDao;
        this.roomMapper = roomMapper;
        this.bedMapper = bedMapper;
    }

    /** Buồng đang dùng; tùy chọn lọc theo khoa và chỉ lấy buồng còn chỗ. */
    @Override
    @Transactional(readOnly = true)
    public List<RoomResponse> listRooms(Long departmentId, boolean availableOnly) {
        return roomMapper.toResponseList(roomDao.findActive(departmentId, availableOnly));
    }

    /** Giường đang dùng của một buồng; buồng không tồn tại hoặc đã ngừng dùng thì báo lỗi 404. */
    @Override
    @Transactional(readOnly = true)
    public List<BedResponse> listBeds(Long roomId, boolean availableOnly) {
        Room room = roomDao.findById(roomId)
                .filter(r -> Boolean.TRUE.equals(r.getIsActive()))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "ROOM_NOT_FOUND",
                        "Khong tim thay buong id=" + roomId));
        return bedMapper.toResponseList(bedDao.findActiveByRoomId(room.getId(), availableOnly));
    }
}
