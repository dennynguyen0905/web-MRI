package com.vrris.pacs.mapper;

import com.vrris.pacs.dto.request.StudyCreateRequest;
import com.vrris.pacs.dto.response.StudyResponse;
import com.vrris.pacs.model.Study;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;

/**
 * Hai bên đều dùng cùng enum, nên MapStruct map theo tên hằng.
 */
@Mapper(componentModel = "spring")
public interface StudyMapper {

    @Mapping(target = "performedBy", ignore = true)
    @Mapping(target = "readingUser", ignore = true)
    @Mapping(target = "approvingUser", ignore = true)
    @Mapping(target = "patient", ignore = true)
    @Mapping(target = "order", ignore = true)
    @Mapping(target = "serviceItem", ignore = true)
    @Mapping(target = "device", ignore = true)
    @Mapping(target = "department", ignore = true)
    @Mapping(target = "currentReport", ignore = true)
    StudyResponse toResponse(Study study);

    @Mapping(target = "id", ignore = true)
    @Mapping(target = "accessionNumber", ignore = true)
    @Mapping(target = "orderId", ignore = true)
    @Mapping(target = "status", ignore = true)
    @Mapping(target = "studyInstanceUid", ignore = true)
    @Mapping(target = "startedAt", ignore = true)
    @Mapping(target = "completedAt", ignore = true)
    @Mapping(target = "dueAt", ignore = true)
    @Mapping(target = "performedByUserId", ignore = true)
    @Mapping(target = "readingUserId", ignore = true)
    @Mapping(target = "approvingUserId", ignore = true)
    @Mapping(target = "createdAt", ignore = true)
    @Mapping(target = "updatedAt", ignore = true)
    @Mapping(target = "rowVersion", ignore = true)
    Study toEntity(StudyCreateRequest request);
}
