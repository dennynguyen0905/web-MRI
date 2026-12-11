package com.vrris.pacs.rest;

import com.vrris.pacs.dto.request.ClinicalSnapshotUpdateRequest;
import com.vrris.pacs.dto.request.ImagingOrderCreateRequest;
import com.vrris.pacs.dto.request.ImagingOrderUpdateRequest;
import com.vrris.pacs.dto.request.StudyCreateRequest;
import com.vrris.pacs.dto.response.ClinicalSnapshotResponse;
import com.vrris.pacs.dto.response.ClinicalSnapshotVersionResponse;
import com.vrris.pacs.dto.response.ClinicalSnapshotVersionSummaryResponse;
import com.vrris.pacs.dto.response.ImagingOrderPageResponse;
import com.vrris.pacs.dto.response.ImagingOrderResponse;
import com.vrris.pacs.dto.response.StudyResponse;
import com.vrris.pacs.service.ClinicalSnapshotService;
import com.vrris.pacs.service.ImagingOrderService;
import com.vrris.pacs.service.StudyService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

import static com.vrris.pacs.rest.RestSupport.CLINICAL_WRITE_ROLES;
import static com.vrris.pacs.rest.RestSupport.READ_ROLES;
import static com.vrris.pacs.rest.RestSupport.WRITE_ORDER_ROLES;

@RestController
@RequestMapping("/imaging-orders")
@Tag(name = "imaging-orders", description = "Quản lý chỉ định chụp")
public class ImagingOrderController {

    private final ImagingOrderService imagingOrderService;
    private final StudyService studyService;
    private final ClinicalSnapshotService clinicalSnapshotService;

    public ImagingOrderController(ImagingOrderService imagingOrderService, StudyService studyService,
                                  ClinicalSnapshotService clinicalSnapshotService) {
        this.imagingOrderService = imagingOrderService;
        this.studyService = studyService;
        this.clinicalSnapshotService = clinicalSnapshotService;
    }

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Danh sách chỉ định")
    @ApiResponse(responseCode = "200", description = "Danh sách chỉ định")
    @PreAuthorize(READ_ROLES)
    public ImagingOrderPageResponse listImagingOrders(
            @RequestParam(name = "patient_id", required = false) Long patientId,
            @RequestParam(name = "order_code", required = false) String orderCode,
            @RequestParam(name = "visit_code", required = false) String visitCode,
            @RequestParam(required = false) Integer page,
            @RequestParam(name = "page_size", required = false) Integer pageSize,
            @RequestParam(required = false) String sort
    ) {
        return imagingOrderService.search(patientId, orderCode, visitCode, page, pageSize, sort);
    }

    @GetMapping(path = "/{orderId}", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Chi tiết chỉ định")
    @ApiResponse(responseCode = "200", description = "Chỉ định kèm các ca chụp")
    @PreAuthorize(READ_ROLES)
    public ImagingOrderResponse getImagingOrder(@PathVariable Long orderId) {
        return imagingOrderService.getById(orderId);
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Tạo chỉ định nhập tay")
    @ApiResponse(responseCode = "201", description = "Đã tạo")
    @PreAuthorize(WRITE_ORDER_ROLES)
    public ImagingOrderResponse createImagingOrder(@Valid @RequestBody ImagingOrderCreateRequest request) {
        return imagingOrderService.create(request);
    }

    @PatchMapping(path = "/{orderId}", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Sửa chỉ định")
    @ApiResponse(responseCode = "200", description = "Đã cập nhật")
    @PreAuthorize(WRITE_ORDER_ROLES)
    public ImagingOrderResponse updateImagingOrder(@PathVariable Long orderId, @Valid @RequestBody ImagingOrderUpdateRequest request) {
        return imagingOrderService.update(orderId, request);
    }

    @GetMapping(path = "/{orderId}/clinical-snapshot", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Thông tin lâm sàng của chỉ định")
    @ApiResponse(responseCode = "200", description = "Dữ liệu lâm sàng")
    @PreAuthorize(READ_ROLES)
    public ClinicalSnapshotResponse getClinicalSnapshot(@PathVariable Long orderId) {
        return imagingOrderService.getClinicalSnapshot(orderId);
    }

    @PutMapping(path = "/{orderId}/clinical-snapshot", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Sửa thông tin lâm sàng của chỉ định (ghi một phiên bản mới)")
    @ApiResponse(responseCode = "200", description = "Đã ghi phiên bản mới")
    @PreAuthorize(CLINICAL_WRITE_ROLES)
    public ClinicalSnapshotResponse updateClinicalSnapshot(
            @PathVariable Long orderId, @Valid @RequestBody ClinicalSnapshotUpdateRequest request) {
        return clinicalSnapshotService.update(orderId, request);
    }

    @GetMapping(path = "/{orderId}/clinical-snapshot/versions", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Lịch sử phiên bản thông tin lâm sàng")
    @ApiResponse(responseCode = "200", description = "Danh sách phiên bản, mới nhất trước")
    @PreAuthorize(READ_ROLES)
    public List<ClinicalSnapshotVersionSummaryResponse> listClinicalSnapshotVersions(@PathVariable Long orderId) {
        return clinicalSnapshotService.listVersions(orderId);
    }

    @GetMapping(path = "/{orderId}/clinical-snapshot/versions/{versionNo}", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Một phiên bản thông tin lâm sàng kèm nội dung")
    @ApiResponse(responseCode = "200", description = "Phiên bản được chọn")
    @PreAuthorize(READ_ROLES)
    public ClinicalSnapshotVersionResponse getClinicalSnapshotVersion(
            @PathVariable Long orderId, @PathVariable int versionNo) {
        return clinicalSnapshotService.getVersion(orderId, versionNo);
    }

    @PostMapping(path = "/{orderId}/studies", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Thêm ca chụp vào chỉ định")
    @ApiResponse(responseCode = "201", description = "Đã tạo ca chụp")
    @PreAuthorize(WRITE_ORDER_ROLES)
    public StudyResponse addStudyToOrder(@PathVariable Long orderId, @Valid @RequestBody StudyCreateRequest request) {
        return studyService.addToOrder(orderId, request);
    }
}
