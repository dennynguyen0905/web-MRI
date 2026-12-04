package com.vrris.pacs.dao;

import com.vrris.pacs.model.Bed;

import java.util.List;
import java.util.Optional;

public interface BedDao extends BaseDao<Bed, Long> {

    /**
     * Giuong dang dung (is_active = 1) cua mot buong, sap theo so giuong. Chi lay giuong trong khi
     * onlyFree = true (is_occupied = 0).
     */
    List<Bed> findActiveByRoomId(Long roomId, boolean onlyFree);

    Optional<Bed> findByCode(String code);

    /**
     * Chi lay room_id (truy van vo huong, KHONG dua entity vao persistence context) - dung de biet can
     * khoa buong nao truoc khi doc giuong bang {@link #findByIdForUpdate(Long)}.
     */
    Optional<Long> findRoomIdByBedId(Long bedId);

    /**
     * Doc giuong KEM khoa ghi, du lieu moi nhat da commit. Goi SAU KHI da khoa buong cua giuong
     * (RoomDao.findByIdForUpdate) va CHUA tung doc entity nay bang truy van thuong trong cung giao
     * dich, neu khong MySQL REPEATABLE READ co the tra ban cu tu snapshot.
     */
    Optional<Bed> findByIdForUpdate(Long id);

    /** Moi giuong cua buong (ke ca ngung dung) kem khoa ghi - de tinh lai room.is_full. */
    List<Bed> findByRoomIdForUpdate(Long roomId);
}
