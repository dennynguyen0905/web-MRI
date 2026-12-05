package com.vrris.pacs.mapper;

import com.vrris.pacs.dto.response.RoomResponse;
import com.vrris.pacs.model.Room;
import org.mapstruct.Mapper;

import java.util.List;

@Mapper(componentModel = "spring")
public interface RoomMapper {

    RoomResponse toResponse(Room room);

    List<RoomResponse> toResponseList(List<Room> rooms);
}
