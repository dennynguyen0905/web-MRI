package com.vrris.pacs.rest;

import com.vrris.pacs.dto.request.ImageUploadFile;
import com.vrris.pacs.dto.request.StudyUpdateRequest;
import com.vrris.pacs.dto.request.TransitionRequest;
import com.vrris.pacs.dto.request.WorklistFilterRequest;
import com.vrris.pacs.dto.request.WorklistLocationParams;
import com.vrris.pacs.dto.request.WorklistPageParams;
import com.vrris.pacs.dto.request.WorklistServiceParams;
import com.vrris.pacs.dto.response.ExportDocumentResponse;
import com.vrris.pacs.dto.response.StatusCountsResponse;
import com.vrris.pacs.dto.response.StatusHistoryEntry;
import com.vrris.pacs.dto.response.StudyDetailResponse;
import com.vrris.pacs.dto.response.StudyImageUploadResponse;
import com.vrris.pacs.dto.response.StudyPageResponse;
import com.vrris.pacs.dto.response.StudyResponse;
import com.vrris.pacs.dto.response.TransitionResponse;
import com.vrris.pacs.dto.response.ViewerLinkResponse;
import com.vrris.pacs.security.ViewerAccessCookie;
import com.vrris.pacs.service.StudyExportService;
import com.vrris.pacs.service.StudyImageService;
import com.vrris.pacs.service.StudyService;
import com.vrris.pacs.service.StudyTransitionService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.core.io.Resource;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.util.List;

import static com.vrris.pacs.rest.RestSupport.READ_ROLES;
import static com.vrris.pacs.rest.RestSupport.TECHNICIAN_ROLE;
import static com.vrris.pacs.rest.RestSupport.TRANSITION_ROLES;
import static com.vrris.pacs.rest.RestSupport.WRITE_ORDER_ROLES;
import static com.vrris.pacs.rest.RestSupport.attachment;

@RestController
@RequestMapping("/studies")
@Tag(name = "studies", description = "Quản lý ca chụp")
public class StudyController {

    private final StudyService studyService;
    private final StudyTransitionService studyTransitionService;
    private final StudyExportService studyExportService;
    private final StudyImageService studyImageService;
    private final ViewerAccessCookie viewerAccessCookie;

    public StudyController(StudyService studyService, StudyTransitionService studyTransitionService,
                           StudyExportService studyExportService, StudyImageService studyImageService,
                           ViewerAccessCookie viewerAccessCookie) {
        this.studyService = studyService;
        this.studyTransitionService = studyTransitionService;
        this.studyExportService = studyExportService;
        this.studyImageService = studyImageService;
        this.viewerAccessCookie = viewerAccessCookie;
    }

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Worklist ca chụp")
    @ApiResponse(responseCode = "200", description = "Một trang worklist")
    @PreAuthorize(READ_ROLES)
    public StudyPageResponse listStudies(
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
            @ParameterObject @ModelAttribute WorklistServiceParams service,
            @ParameterObject @ModelAttribute WorklistLocationParams location,
            @ParameterObject @ModelAttribute WorklistPageParams paging
    ) {
        WorklistFilterRequest filter = new WorklistFilterRequest(tab, status, departmentId, deviceId, modality,
                patientClass, timeField, dateFrom, dateTo, patientCode, fullName, visitCode, orderCode,
                location.orderingDepartmentId(), location.room(), location.bed(),
                service.serviceItemId(), service.bodyPart());
        return studyService.search(filter, paging.page(), paging.pageSize(), paging.sort());
    }

    @GetMapping(path = "/status-counts", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Đếm số ca theo từng trạng thái")
    @ApiResponse(responseCode = "200", description = "Số ca theo từng trạng thái")
    @PreAuthorize(READ_ROLES)
    public StatusCountsResponse getStatusCounts(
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
            @ParameterObject @ModelAttribute WorklistServiceParams service,
            @ParameterObject @ModelAttribute WorklistLocationParams location
    ) {
        // Endpoint này không nhận tab và trạng thái, nên truyền null.
        WorklistFilterRequest filter = new WorklistFilterRequest(null, null, departmentId, deviceId, modality,
                patientClass, timeField, dateFrom, dateTo, patientCode, fullName, visitCode, orderCode,
                location.orderingDepartmentId(), location.room(), location.bed(),
                service.serviceItemId(), service.bodyPart());
        return studyService.getStatusCounts(filter);
    }

    @GetMapping(path = "/export", produces = "text/csv;charset=UTF-8")
    @Operation(summary = "Xuất danh sách ca chụp ra CSV")
    @ApiResponse(responseCode = "200", description = "File CSV, UTF-8 kèm BOM")
    @ApiResponse(responseCode = "422", description = "Bộ lọc khớp quá nhiều dòng so với giới hạn xuất")
    @PreAuthorize(READ_ROLES)
    public ResponseEntity<Resource> exportStudies(
            @RequestParam(name = "order_id", required = false) Long orderId,
            @RequestParam(required = false) String status,
            @RequestParam(name = "device_id", required = false) Long deviceId,
            @RequestParam(required = false) String q,
            @RequestParam(name = "patient_code", required = false) String patientCode,
            @RequestParam(name = "full_name", required = false) String fullName,
            @RequestParam(required = false) String sort
    ) {
        ExportDocumentResponse doc = studyExportService.exportCsv(orderId, status, deviceId, q, patientCode, fullName, sort);
        return attachment(doc.fileName(), "text/csv;charset=UTF-8", doc.content());
    }

    @GetMapping(path = "/{studyId}", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Chi tiết một ca chụp")
    @ApiResponse(responseCode = "200", description = "Chi tiết ca chụp")
    @PreAuthorize(READ_ROLES)
    public StudyDetailResponse getStudy(@PathVariable Long studyId) {
        return studyService.getDetailById(studyId);
    }

    @GetMapping(path = "/{studyId}/viewer-link", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Lấy link mở ảnh trên OHIF Viewer")
    @ApiResponse(responseCode = "200", description = "Link mở ảnh trên OHIF Viewer")
    @ApiResponse(responseCode = "422", description = "Ca chụp chưa có ảnh trong PACS")
    @PreAuthorize(READ_ROLES)
    public ViewerLinkResponse getViewerLink(@PathVariable Long studyId, HttpServletRequest request,
                                            HttpServletResponse response) {
        ViewerLinkResponse link = studyService.getViewerLink(studyId);
        response.addHeader(HttpHeaders.SET_COOKIE,
                viewerAccessCookie.grant(request, link.studyInstanceUid()).toString());
        return link;
    }

    @PatchMapping(path = "/{studyId}", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Sửa thông tin ca chụp")
    @ApiResponse(responseCode = "200", description = "Đã cập nhật")
    @ApiResponse(responseCode = "400", description = "study_instance_uid không đúng định dạng UID của DICOM")
    @ApiResponse(responseCode = "403", description = "Sai vai trò, hoặc bác sĩ lâm sàng đặt study_instance_uid")
    @ApiResponse(responseCode = "409", description = "Ca đã duyệt hoặc đã hủy, hoặc study_instance_uid trùng ca khác")
    @PreAuthorize(WRITE_ORDER_ROLES)
    public StudyResponse updateStudy(@PathVariable Long studyId, @Valid @RequestBody StudyUpdateRequest request) {
        return studyService.update(studyId, request);
    }

    @PostMapping(path = "/{studyId}/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Tải ảnh DICOM của ca chụp lên PACS (đường phụ)")
    @ApiResponse(responseCode = "200", description = "PACS đã nhận ảnh; file lệch định danh nằm trong rejected")
    @ApiResponse(responseCode = "409", description = "Ca đã hủy, hoặc study_instance_uid đã gán cho ca khác")
    @ApiResponse(responseCode = "413", description = "Vượt giới hạn dung lượng của máy chủ")
    @ApiResponse(responseCode = "422", description = "Không có file DICOM hợp lệ nào")
    @ApiResponse(responseCode = "502", description = "Không kết nối được PACS")
    @PreAuthorize(TECHNICIAN_ROLE)
    public StudyImageUploadResponse uploadImages(
            @PathVariable Long studyId,
            @RequestPart("files") List<MultipartFile> files,
            @Parameter(description = "UID trình duyệt đọc được từ header file, chỉ để đối chiếu")
            @RequestParam(name = "expected_study_instance_uid", required = false) String expectedStudyInstanceUid
    ) {
        List<ImageUploadFile> uploads = files.stream()
                .map(f -> new ImageUploadFile(f.getOriginalFilename(), f.getSize(), f::getInputStream))
                .toList();
        return studyImageService.upload(studyId, uploads, expectedStudyInstanceUid);
    }

    @PostMapping(path = "/{studyId}/transitions", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Chuyển trạng thái ca chụp")
    @ApiResponse(responseCode = "200", description = "Đã chuyển trạng thái")
    @PreAuthorize(TRANSITION_ROLES)
    public TransitionResponse transitionStudy(@PathVariable Long studyId, @Valid @RequestBody TransitionRequest request) {
        return studyTransitionService.transition(studyId, request);
    }

    @GetMapping(path = "/{studyId}/status-history", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Lịch sử chuyển trạng thái ca chụp")
    @ApiResponse(responseCode = "200", description = "Danh sách lịch sử chuyển trạng thái")
    @PreAuthorize(READ_ROLES)
    public List<StatusHistoryEntry> listStatusHistory(@PathVariable Long studyId) {
        return studyTransitionService.listStatusHistory(studyId);
    }
}
