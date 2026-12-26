package com.vrris.pacs.rest;

import com.vrris.pacs.dto.request.WorklistFilterRequest;
import com.vrris.pacs.dto.request.WorklistServiceParams;
import com.vrris.pacs.dto.response.WardResponse;
import com.vrris.pacs.service.WardService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

import static com.vrris.pacs.rest.RestSupport.READ_ROLES;

/**
 * Cây khoa lâm sàng ở thanh bên trái worklist: Cấp cứu, Nội tổng hợp, Ngoại tổng hợp… mở ra Buồng → Giường
 * ({@code doc/17-quan-ly-buong-giuong.md}), giống Khoa Chẩn đoán hình ảnh mở ra Nhóm máy → Máy chụp.
 *
 * <p>Nhận cùng bộ lọc với {@code GET /studies} (trừ vị trí, phân trang, sắp xếp) để số ca ghi cạnh mỗi nút
 * khớp với bảng đang xem. Phản hồi chỉ có số đếm, không có dữ liệu định danh bệnh nhân.
 */
@RestController
@RequestMapping("/wards")
@Tag(name = "worklist", description = "Worklist ca chụp")
public class WardController {

    private final WardService wardService;

    public WardController(WardService wardService) {
        this.wardService = wardService;
    }

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Cây khoa lâm sàng (Khoa → Buồng → Giường) kèm số giường có người và số ca ở từng nút")
    @ApiResponse(responseCode = "200", description = "Các khoa lâm sàng theo thứ tự hiển thị")
    @PreAuthorize(READ_ROLES)
    public List<WardResponse> listWards(
            @Parameter(description = "PENDING | DONE") @RequestParam(required = false) String tab,
            @Parameter(description = "Lọc theo một hoặc nhiều trạng thái") @RequestParam(required = false) List<String> status,
            @Parameter(description = "Khoa hoặc nhóm, gồm cả nhánh con") @RequestParam(name = "department_id", required = false) List<Long> departmentId,
            @Parameter(description = "Lọc theo máy chụp") @RequestParam(name = "device_id", required = false) List<Long> deviceId,
            @Parameter(description = "Lọc theo một hoặc nhiều loại máy") @RequestParam(required = false) List<String> modality,
            @Parameter(description = "Lọc theo loại bệnh nhân") @RequestParam(name = "patient_class", required = false) String patientClass,
            @Parameter(description = "SCHEDULED | ORDERED | COMPLETED") @RequestParam(name = "time_field", required = false) String timeField,
            @Parameter(description = "Từ ngày") @RequestParam(name = "date_from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateFrom,
            @Parameter(description = "Đến ngày") @RequestParam(name = "date_to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateTo,
            @Parameter(description = "Tìm theo mã bệnh nhân") @RequestParam(name = "patient_code", required = false) String patientCode,
            @Parameter(description = "Tìm theo họ tên bệnh nhân") @RequestParam(name = "full_name", required = false) String fullName,
            @Parameter(description = "Tìm theo mã lần khám") @RequestParam(name = "visit_code", required = false) String visitCode,
            @Parameter(description = "Tìm theo mã phiếu chỉ định") @RequestParam(name = "order_code", required = false) String orderCode,
            @ParameterObject @ModelAttribute WorklistServiceParams service
    ) {
        return wardService.getWardTree(new WorklistFilterRequest(tab, status, departmentId, deviceId, modality,
                patientClass, timeField, dateFrom, dateTo, patientCode, fullName, visitCode, orderCode, null, null, null,
                service.serviceItemId(), service.bodyPart()));
    }
}
