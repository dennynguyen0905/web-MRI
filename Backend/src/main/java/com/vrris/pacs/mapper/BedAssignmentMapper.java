package com.vrris.pacs.mapper;

import com.vrris.pacs.dto.response.BedAssignmentResponse;
import com.vrris.pacs.model.BedAssignment;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;

@Mapper(componentModel = "spring")
public interface BedAssignmentMapper {

    /** Mã buồng và mã giường không nằm trong bảng đợt nằm; service tra cứu rồi truyền vào. */
    @Mapping(target = "bedCode", source = "bedCode")
    @Mapping(target = "roomCode", source = "roomCode")
    BedAssignmentResponse toResponse(BedAssignment assignment, String bedCode, String roomCode);
}
