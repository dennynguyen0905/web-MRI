package com.vrris.pacs.dto.request;

import java.time.LocalDate;
import java.util.List;

/**
 * Bộ lọc dùng chung của worklist: endpoint lấy danh sách ca và endpoint đếm theo trạng thái nhận y
 * nguyên bộ tham số này.
 *
 * Gom 13 tham số query thành một đối tượng thay vì truyền rời xuống service và DAO: nhiều tham số
 * String cạnh nhau rất dễ gọi sai thứ tự mà compiler không báo được.
 *
 * Giá trị null hoặc rỗng, kể cả danh sách rỗng, nghĩa là không lọc theo điều kiện đó. Các trường chọn
 * từ danh mục để là String thô vì tầng rest không phụ thuộc vào enum; service parse và trả 400 khi sai.
 */
public record WorklistFilterRequest(
        String tab,
        List<String> status,
        List<Long> departmentId,
        List<Long> deviceId,
        String modality,
        String patientClass,
        String timeField,
        LocalDate dateFrom,
        LocalDate dateTo,
        String patientCode,
        String fullName,
        String visitCode,
        String orderCode
) {
}
