package com.vrris.pacs.dto.response;

/** Mot giuong trong schema "WardRoom.beds" (doc/api/openapi.yaml). */
public record WardBedResponse(
        Long id,
        String code,
        Integer sortOrder
) {
}
