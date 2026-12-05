package com.vrris.pacs.dto.request;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Body xếp bệnh nhân vào một giường. Bệnh nhân đang nằm giường khác thì đây là chuyển giường. */
public record BedAssignRequest(
        @NotNull Long patientId,
        @Size(max = 50) String visitCode
) {
}
