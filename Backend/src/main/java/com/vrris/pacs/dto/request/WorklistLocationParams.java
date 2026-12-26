package com.vrris.pacs.dto.request;

import org.springframework.web.bind.annotation.BindParam;

import java.util.List;

/**
 * Tham số "vị trí" của worklist cho cây khoa lâm sàng ở thanh bên trái (Cấp cứu, Nội, Ngoại…).
 *
 * Ba danh sách gộp bằng OR thành một điều kiện: ca khớp khi phiếu chỉ định thuộc bất kỳ khoa chỉ định,
 * buồng hoặc giường nào đã chọn, hoặc bệnh nhân đang nằm giường/buồng/khoa đó.
 * Gom thành một đối tượng để endpoint worklist không vượt giới hạn số tham số của Checkstyle;
 * {@link BindParam} giữ tên query snake_case của hợp đồng API.
 *
 * @param orderingDepartmentId khoa chỉ định của phiếu (query {@code ordering_department_id})
 * @param room                 mã buồng ghi trên phiếu, ví dụ {@code 103}
 * @param bed                  mã giường ghi trên phiếu, ví dụ {@code 103.2}
 */
public record WorklistLocationParams(
        @BindParam("ordering_department_id") List<Long> orderingDepartmentId,
        List<String> room,
        List<String> bed
) {
}
