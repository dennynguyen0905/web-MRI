package com.vrris.pacs.service;

import com.vrris.pacs.dto.response.BedResponse;
import com.vrris.pacs.dto.response.RoomResponse;

import java.util.List;

/** Danh muc buong / giuong cho dropdown "Khoa -> Buong -> Giuong" (doc/17-quan-ly-buong-giuong.md). */
public interface RoomService {

    /** Buong dang dung, loc theo khoa khi departmentId khac null; availableOnly = chi buong con cho. */
    List<RoomResponse> listRooms(Long departmentId, boolean availableOnly);

    /** Giuong dang dung cua mot buong; availableOnly = chi giuong dang trong. 404 khi buong khong ton tai. */
    List<BedResponse> listBeds(Long roomId, boolean availableOnly);
}
