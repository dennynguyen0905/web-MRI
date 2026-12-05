package com.vrris.pacs.service;

import com.vrris.pacs.dto.response.WardRoomResponse;

import java.util.List;

public interface WardRoomService {

    /** Danh muc buong (kem giuong) dang hoat dong; departmentId null = moi khoa. */
    List<WardRoomResponse> listRooms(Long departmentId);
}
