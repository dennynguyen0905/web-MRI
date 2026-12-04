package com.vrris.pacs.dto.request;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Khop schema "BedAssignRequest" trong doc/api/openapi.yaml: xep benh nhan vao mot giuong
 * (POST /beds/{bedId}/assignments). Benh nhan dang nam giuong khac thi day la chuyen giuong.
 */
public record BedAssignRequest(
        @NotNull Long patientId,
        @Size(max = 50) String visitCode
) {
}
