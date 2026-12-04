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
 * Danh muc buong / giuong la du lieu tham chieu (giong khoa), khong phai du lieu benh nhan -> khong
 * ghi audit_log (doc/02-erd.md, doc/15-kien-truc-backend.md muc 10).
 */
@Service
public class RoomServiceImpl implements RoomService {

    private final RoomDao roomDao;
    private final BedDao bedDao;
    private final RoomMapper roomMapper;
    private final BedMapper bedMapper;

    // Khoi tao service voi DAO va mapper cua buong/giuong.
    public RoomServiceImpl(RoomDao roomDao, BedDao bedDao, RoomMapper roomMapper, BedMapper bedMapper) {
        this.roomDao = roomDao;
        this.bedDao = bedDao;
        this.roomMapper = roomMapper;
        this.bedMapper = bedMapper;
    }

    // Lay danh sach buong dang dung, tuy chon loc theo khoa va chi lay buong con cho.
    @Override
    @Transactional(readOnly = true)
    public List<RoomResponse> listRooms(Long departmentId, boolean availableOnly) {
        return roomMapper.toResponseList(roomDao.findActive(departmentId, availableOnly));
    }

    // Lay danh sach giuong dang dung cua mot buong; bao loi 404 khi buong khong ton tai hoac da ngung dung.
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
