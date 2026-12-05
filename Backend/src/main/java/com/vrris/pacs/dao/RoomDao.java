package com.vrris.pacs.dao;

import com.vrris.pacs.model.Room;

import java.util.List;
import java.util.Optional;

public interface RoomDao extends BaseDao<Room, Long> {

    /**
     * Buong dang dung (is_active = 1), sap theo tang roi ma buong. Loc theo khoa khi departmentId
     * khac null; chi lay buong con cho khi onlyWithFreeBeds = true (is_full = 0).
     */
    List<Room> findActive(Long departmentId, boolean onlyWithFreeBeds);

    Optional<Room> findByCode(String code);

    /**
     * Doc buong KEM khoa ghi (SELECT ... FOR UPDATE). Moi thao tac doi chu giuong trong mot buong
     * phai khoa buong truoc de hai giao dich khong cung sua co is_full; khoa nhieu buong thi khoa theo
     * id tang dan de khong deadlock.
     */
    Optional<Room> findByIdForUpdate(Long id);
}
