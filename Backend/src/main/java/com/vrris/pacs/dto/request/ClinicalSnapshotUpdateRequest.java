package com.vrris.pacs.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * Nội dung sửa thông tin lâm sàng của một chỉ định (PUT /imaging-orders/{id}/clinical-snapshot).
 *
 * Gửi ĐỦ bốn phần có thể sửa (overview, labs, drugs, surgery) — phần nào không đổi thì gửi lại nguyên văn.
 * Phần "functional" (tab 3) không nằm ở đây: tab đó lấy từ dịch vụ và báo cáo của RIS, không phải từ snapshot.
 *
 * baseVersion là số phiên bản mà người dùng đã đọc (clinical_snapshot.version_no); khác với phiên bản hiện hành
 * thì 409. Chỉ định chưa có snapshot thì gửi baseVersion = 0 để tạo mới.
 */
public record ClinicalSnapshotUpdateRequest(
        @NotNull @Min(0) Integer baseVersion,
        @NotNull @Size(max = 40) Map<@NotBlank @Size(max = 100) String, @NotNull @Size(max = 2000) String> overview,
        @NotNull @Size(max = 100) List<@NotNull @Valid LabItem> labs,
        @NotNull @Size(max = 100) List<@NotNull @Valid DrugItem> drugs,
        @NotNull @Size(max = 50) List<@NotNull @Valid SurgeryItem> surgery,
        @Size(max = 500) String changeNote
) {

    /** Một dòng xét nghiệm; số thứ tự do server đánh theo thứ tự gửi. */
    public record LabItem(
            @NotBlank @Size(max = 300) String ten,
            @NotBlank @Size(max = 30) String trangThai
    ) {
    }

    /** Một dòng đơn thuốc/vật tư. */
    public record DrugItem(
            @NotBlank @Size(max = 200) String ten,
            @NotNull @Positive @Max(10000) Integer soLuong,
            @NotBlank @Size(max = 30) String donVi
    ) {
    }

    /** Một dòng phẫu thuật/thủ thuật. */
    public record SurgeryItem(
            @NotBlank @Size(max = 300) String ten,
            LocalDate ngay,
            @Size(max = 1000) String ghiChu
    ) {
    }
}
