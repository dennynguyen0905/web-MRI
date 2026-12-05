package com.vrris.pacs.mapper;

import com.vrris.pacs.dto.response.BedAssignmentResponse;
import com.vrris.pacs.model.BedAssignment;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;

@Mapper(componentModel = "spring")
public interface BedAssignmentMapper {

    /** bedCode/roomCode khong nam trong bed_assignment - service lay tu Bed/Room roi truyen vao. */
    @Mapping(target = "bedCode", source = "bedCode")
    @Mapping(target = "roomCode", source = "roomCode")
    BedAssignmentResponse toResponse(BedAssignment assignment, String bedCode, String roomCode);
}
