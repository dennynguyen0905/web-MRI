package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.WardBedDao;
import com.vrris.pacs.dao.WardRoomDao;
import com.vrris.pacs.dto.response.WardRoomResponse;
import com.vrris.pacs.mapper.WardRoomMapper;
import com.vrris.pacs.model.WardBed;
import com.vrris.pacs.model.WardRoom;
import com.vrris.pacs.service.WardRoomService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Danh muc buong/giuong (V11) - du lieu danh muc, khong phai du lieu benh nhan -> khong ghi
 * audit_log (giong DepartmentServiceImpl).
 */
@Service
public class WardRoomServiceImpl implements WardRoomService {

    private final WardRoomDao wardRoomDao;
    private final WardBedDao wardBedDao;
    private final WardRoomMapper wardRoomMapper;

    public WardRoomServiceImpl(WardRoomDao wardRoomDao, WardBedDao wardBedDao, WardRoomMapper wardRoomMapper) {
        this.wardRoomDao = wardRoomDao;
        this.wardBedDao = wardBedDao;
        this.wardRoomMapper = wardRoomMapper;
    }

    // Lấy buồng đang hoạt động (lọc theo khoa nếu có) và gắn giường của từng buồng - 2 truy vấn, không N+1.
    @Override
    @Transactional(readOnly = true)
    public List<WardRoomResponse> listRooms(Long departmentId) {
        List<WardRoom> rooms = wardRoomDao.findActive(departmentId);
        List<Long> roomIds = rooms.stream().map(WardRoom::getId).toList();
        Map<Long, List<WardBed>> bedsByRoom = wardBedDao.findActiveByRoomIds(roomIds).stream()
                .collect(Collectors.groupingBy(WardBed::getRoomId));
        return rooms.stream()
                .map(room -> wardRoomMapper.toResponse(room, bedsByRoom.getOrDefault(room.getId(), List.of())))
                .toList();
    }
}
