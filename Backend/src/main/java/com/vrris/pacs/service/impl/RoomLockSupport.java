package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.BedDao;
import com.vrris.pacs.dao.RoomDao;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.Bed;
import com.vrris.pacs.model.Room;
import com.vrris.pacs.rule.RoomOccupancyRule;
import org.springframework.http.HttpStatus;

/**
 * Khóa buồng và tính lại cờ hết chỗ, dùng chung cho luồng xếp giường và màn quản trị (doc/17 mục 4.4).
 *
 * Mọi thao tác sửa buồng/giường phải khóa buồng trước, giường sau: ghi từ bản đọc cũ sẽ đè mất cờ is_occupied /
 * is_full người khác vừa cập nhật.
 */
final class RoomLockSupport {

    private RoomLockSupport() {
    }

    /** Khóa một buồng và đọc lại dữ liệu mới nhất; buồng không tồn tại thì trả 404. */
    static Room lockRoom(RoomDao roomDao, Long roomId) {
        return roomDao.findByIdForUpdate(roomId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "ROOM_NOT_FOUND",
                        "Khong tim thay buong id=" + roomId));
    }

    /**
     * Tính lại cờ buồng hết chỗ từ các giường đọc kèm khóa; buồng phải được khóa trước bằng lockRoom.
     *
     * Luôn đặt lại từ số giường thật, không cộng dồn +1/-1, để cờ không bị lệch tích lũy theo thời gian.
     */
    static void recomputeRoomFull(RoomDao roomDao, BedDao bedDao, Room room) {
        int active = 0;
        int occupied = 0;
        for (Bed bed : bedDao.findByRoomIdForUpdate(room.getId())) {
            if (Boolean.TRUE.equals(bed.getIsActive())) {
                active++;
                if (Boolean.TRUE.equals(bed.getIsOccupied())) {
                    occupied++;
                }
            }
        }
        room.setIsFull(RoomOccupancyRule.isFull(active, occupied));
        roomDao.save(room);
    }
}
