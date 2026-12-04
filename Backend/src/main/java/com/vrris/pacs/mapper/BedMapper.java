package com.vrris.pacs.mapper;

import com.vrris.pacs.dto.response.BedResponse;
import com.vrris.pacs.model.Bed;
import org.mapstruct.Mapper;

import java.util.List;

@Mapper(componentModel = "spring")
public interface BedMapper {

    BedResponse toResponse(Bed bed);

    List<BedResponse> toResponseList(List<Bed> beds);
}
