package com.vrris.pacs.dto.request;

import java.time.LocalDate;
import java.util.List;

/**
 * Bộ lọc dùng chung của worklist: endpoint lấy danh sách ca và endpoint đếm theo trạng thái nhận y
 * nguyên bộ tham số này.
 *
 * Gom các tham số query thành một đối tượng thay vì truyền rời xuống service và DAO: nhiều tham số
 * String cạnh nhau rất dễ gọi sai thứ tự mà compiler không báo được.
 *
 * Giá trị null hoặc rỗng, kể cả danh sách rỗng, nghĩa là không lọc theo điều kiện đó. Các trường chọn
 * từ danh mục để là String thô; service parse và trả 400 khi sai.
 *
 * Ba trường vị trí (orderingDepartmentId, room, bed) phục vụ cây khoa lâm sàng ở thanh bên trái: chúng
 * gộp thành MỘT điều kiện, ca khớp khi phiếu chỉ định thuộc bất kỳ khoa, buồng hoặc giường nào đã chọn,
 * hoặc bệnh nhân đang nằm giường/buồng/khoa đó.
 */
public record WorklistFilterRequest(
        String tab,
        List<String> status,
        List<Long> departmentId,
        List<Long> deviceId,
        List<String> modality,
        String patientClass,
        String timeField,
        LocalDate dateFrom,
        LocalDate dateTo,
        String patientCode,
        String fullName,
        String visitCode,
        String orderCode,
        List<Long> orderingDepartmentId,
        List<String> room,
        List<String> bed,
        List<Long> serviceItemId,
        List<String> bodyPart
) {

    /** Bộ lọc không có điều kiện vị trí (khoa chỉ định / buồng / giường) và dịch vụ (chỉ định / bộ phận chụp). */
    public WorklistFilterRequest(String tab, List<String> status, List<Long> departmentId, List<Long> deviceId,
                                 List<String> modality, String patientClass, String timeField,
                                 LocalDate dateFrom, LocalDate dateTo, String patientCode, String fullName,
                                 String visitCode, String orderCode) {
        this(tab, status, departmentId, deviceId, modality, patientClass, timeField, dateFrom, dateTo,
                patientCode, fullName, visitCode, orderCode, null, null, null, null, null);
    }
}
