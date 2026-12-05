package com.vrris.pacs.mapper;

import com.vrris.pacs.dto.response.WardBedResponse;
import com.vrris.pacs.dto.response.WardRoomResponse;
import com.vrris.pacs.model.WardBed;
import com.vrris.pacs.model.WardRoom;
import org.mapstruct.Mapper;

import java.util.List;

@Mapper(componentModel = "spring")
public interface WardRoomMapper {

    WardBedResponse toBedResponse(WardBed bed);

    List<WardBedResponse> toBedResponseList(List<WardBed> beds);

    /** Ghep buong voi danh sach giuong da tai rieng (tranh N+1: service tai giuong mot lan). */
    default WardRoomResponse toResponse(WardRoom room, List<WardBed> beds) {
        return new WardRoomResponse(
                room.getId(),
                room.getDepartmentId(),
                room.getCode(),
                room.getName(),
                room.getSortOrder(),
                toBedResponseList(beds)
        );
    }
}
