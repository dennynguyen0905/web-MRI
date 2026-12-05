package com.vrris.pacs.mapper;

import com.vrris.pacs.dto.response.IdentityConflictResponse;
import com.vrris.pacs.model.IdentityConflict;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;

/**
 * Hai bên đều dùng cùng enum, nên MapStruct map theo tên hằng.
 */
@Mapper(componentModel = "spring")
public interface IdentityConflictMapper {

    @Mapping(target = "resolvedBy", ignore = true)
    IdentityConflictResponse toResponse(IdentityConflict conflict);
}
