package com.vrris.pacs.dto.request;

import com.vrris.pacs.enums.PrintSection;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.util.List;

/**
 * Body ghi nhận một lần in bằng hộp thoại trình duyệt.
 *
 * @param studyId  ca chụp được in
 * @param sections các phần đã in trong lần đó
 */
public record PrintEventRequest(
        @NotNull Long studyId,
        @NotEmpty List<PrintSection> sections) {
}
