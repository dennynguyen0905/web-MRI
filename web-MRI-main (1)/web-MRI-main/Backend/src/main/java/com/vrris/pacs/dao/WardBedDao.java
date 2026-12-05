package com.vrris.pacs.dao;

import com.vrris.pacs.model.WardBed;

import java.util.Collection;
import java.util.List;

public interface WardBedDao extends BaseDao<WardBed, Long> {

    /** Giuong dang hoat dong cua cac buong da cho, theo room_id, sort_order, id. */
    List<WardBed> findActiveByRoomIds(Collection<Long> roomIds);
}
