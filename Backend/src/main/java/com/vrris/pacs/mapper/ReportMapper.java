package com.vrris.pacs.mapper;

import com.vrris.pacs.dto.response.ReportResponse;
import com.vrris.pacs.model.Report;
import org.mapstruct.Mapper;

/**
 * Hai bên đều dùng cùng enum, nên MapStruct map theo tên hằng.
 */
@Mapper(componentModel = "spring")
public interface ReportMapper {

    ReportResponse toResponse(Report report);
}
