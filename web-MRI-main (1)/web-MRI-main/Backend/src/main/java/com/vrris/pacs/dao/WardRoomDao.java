package com.vrris.pacs.dao;

import com.vrris.pacs.model.WardRoom;

import java.util.List;

public interface WardRoomDao extends BaseDao<WardRoom, Long> {

    /** Buong dang hoat dong, theo department_id, sort_order, id. departmentId null = moi khoa. */
    List<WardRoom> findActive(Long departmentId);
}
