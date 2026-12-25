package com.vrris.pacs.mapper;

import com.vrris.pacs.dto.response.ReportResponse;
import com.vrris.pacs.dto.response.UserRef;
import com.vrris.pacs.model.Report;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;

/**
 * Hai bên đều dùng cùng enum, nên MapStruct map theo tên hằng.
 */
@Mapper(componentModel = "spring")
public interface ReportMapper {

    @Mapping(target = "createdBy", ignore = true)
    ReportResponse toResponse(Report report);

    /** Kèm họ tên người tạo báo cáo, do service tra từ bảng app_user. */
    @Mapping(target = "id", source = "report.id")
    @Mapping(target = "createdBy", source = "creator")
    ReportResponse toResponse(Report report, UserRef creator);
}
