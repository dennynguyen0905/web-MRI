package com.vrris.pacs.rest;

import com.vrris.pacs.dto.request.ListExportEventRequest;
import com.vrris.pacs.dto.request.PatientCreateRequest;
import com.vrris.pacs.dto.request.PatientUpdateRequest;
import com.vrris.pacs.dto.response.ExportDocumentResponse;
import com.vrris.pacs.dto.response.PatientPageResponse;
import com.vrris.pacs.dto.response.PatientResponse;
import com.vrris.pacs.dto.response.PatientTimelineResponse;
import com.vrris.pacs.service.PatientService;
import com.vrris.pacs.service.PatientTimelineService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import static com.vrris.pacs.rest.RestSupport.READ_ROLES;
import static com.vrris.pacs.rest.RestSupport.WRITE_ORDER_ROLES;
import static com.vrris.pacs.rest.RestSupport.attachment;

@RestController
@RequestMapping("/patients")
@Tag(name = "patients", description = "Quản lý bệnh nhân")
public class PatientController {

    private final PatientService patientService;
    private final PatientTimelineService patientTimelineService;

    public PatientController(PatientService patientService, PatientTimelineService patientTimelineService) {
        this.patientService = patientService;
        this.patientTimelineService = patientTimelineService;
    }

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Tìm bệnh nhân")
    @ApiResponse(responseCode = "200", description = "Danh sách bệnh nhân")
    @PreAuthorize(READ_ROLES)
    public PatientPageResponse listPatients(
            @RequestParam(required = false) String q,
            @RequestParam(name = "patient_code", required = false) String patientCode,
            @RequestParam(name = "full_name", required = false) String fullName,
            @RequestParam(required = false) String phone,
            @RequestParam(required = false) Integer page,
            @RequestParam(name = "page_size", required = false) Integer pageSize,
            @RequestParam(required = false) String sort
    ) {
        return patientService.search(q, patientCode, fullName, phone, page, pageSize, sort);
    }

    @GetMapping(path = "/export", produces = "text/csv;charset=UTF-8")
    @Operation(summary = "Xuất danh sách bệnh nhân ra CSV")
    @ApiResponse(responseCode = "200", description = "File CSV, UTF-8 kèm BOM")
    @ApiResponse(responseCode = "422", description = "Bộ lọc khớp quá nhiều dòng so với giới hạn xuất")
    @PreAuthorize(READ_ROLES)
    public ResponseEntity<Resource> exportPatients(
            @RequestParam(required = false) String q,
            @RequestParam(name = "patient_code", required = false) String patientCode,
            @RequestParam(name = "full_name", required = false) String fullName,
            @RequestParam(required = false) String sort
    ) {
        ExportDocumentResponse doc = patientService.exportCsv(q, patientCode, fullName, sort);
        return attachment(doc.fileName(), "text/csv;charset=UTF-8", doc.content());
    }

    @PostMapping(path = "/export-events", consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Ghi nhận một lần xuất hoặc in danh sách")
    @ApiResponse(responseCode = "204", description = "Đã ghi nhận")
    @PreAuthorize(READ_ROLES)
    public void recordExportEvent(@Valid @RequestBody ListExportEventRequest request) {
        patientService.recordExportEvent(request);
    }

    @GetMapping(path = "/{patientId}", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Chi tiết bệnh nhân")
    @ApiResponse(responseCode = "200", description = "Bệnh nhân")
    @PreAuthorize(READ_ROLES)
    public PatientResponse getPatient(@PathVariable Long patientId) {
        return patientService.getById(patientId);
    }

    @GetMapping(path = "/{patientId}/timeline", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Hồ sơ / lịch sử khám của bệnh nhân",
            description = "Bệnh nhân kèm mọi chỉ định (mới nhất trước), ca chụp, báo cáo hiện hành và dữ liệu lâm sàng. "
                    + "CLINICIAN không phải người chỉ định thì không thấy dữ liệu lâm sàng của chỉ định đó "
                    + "(clinical_restricted = true), không bị 403.")
    @ApiResponse(responseCode = "200", description = "Hồ sơ bệnh nhân")
    @PreAuthorize(READ_ROLES)
    public PatientTimelineResponse getPatientTimeline(@PathVariable Long patientId) {
        return patientTimelineService.getTimeline(patientId);
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Tạo bệnh nhân")
    @ApiResponse(responseCode = "201", description = "Đã tạo")
    @PreAuthorize(WRITE_ORDER_ROLES)
    public PatientResponse createPatient(@Valid @RequestBody PatientCreateRequest request) {
        return patientService.create(request);
    }

    @PatchMapping(path = "/{patientId}", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Sửa thông tin bệnh nhân")
    @ApiResponse(responseCode = "200", description = "Đã cập nhật")
    @PreAuthorize(WRITE_ORDER_ROLES)
    public PatientResponse updatePatient(@PathVariable Long patientId, @Valid @RequestBody PatientUpdateRequest request) {
        return patientService.update(patientId, request);
    }
}
