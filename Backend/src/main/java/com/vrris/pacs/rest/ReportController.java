package com.vrris.pacs.rest;

import com.vrris.pacs.dto.request.ReportWriteRequest;
import com.vrris.pacs.dto.response.ReportResponse;
import com.vrris.pacs.service.ReportService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

import static com.vrris.pacs.rest.RestSupport.RADIOLOGIST_ROLE;
import static com.vrris.pacs.rest.RestSupport.READ_ROLES;

@RestController
@RequestMapping("/studies/{studyId}/reports")
@Tag(name = "reports", description = "Báo cáo kết quả ca chụp")
public class ReportController {

    private final ReportService reportService;

    public ReportController(ReportService reportService) {
        this.reportService = reportService;
    }

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Mọi phiên bản báo cáo của ca chụp")
    @ApiResponse(responseCode = "200", description = "Danh sách báo cáo")
    @PreAuthorize(READ_ROLES)
    public List<ReportResponse> listReports(@PathVariable Long studyId) {
        return reportService.listVersions(studyId);
    }

    @GetMapping(path = "/current", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Báo cáo hiện hành")
    @ApiResponse(responseCode = "200", description = "Báo cáo hiện hành")
    @ApiResponse(responseCode = "404", description = "Ca chụp chưa có báo cáo")
    @PreAuthorize(READ_ROLES)
    public ReportResponse getCurrentReport(@PathVariable Long studyId) {
        return reportService.getCurrent(studyId);
    }

    @PutMapping(path = "/current", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Lưu nháp báo cáo hiện hành")
    @ApiResponse(responseCode = "200", description = "Đã lưu nháp")
    @ApiResponse(responseCode = "403", description = "Không phải bác sĩ chẩn đoán hình ảnh đang giữ ca")
    @ApiResponse(responseCode = "409", description = "Ca không ở trạng thái đang đọc, hoặc báo cáo không còn được sửa")
    @PreAuthorize(RADIOLOGIST_ROLE)
    public ReportResponse saveCurrentReportDraft(@PathVariable Long studyId,
                                                   @Valid @RequestBody ReportWriteRequest request) {
        return reportService.updateCurrent(studyId, request);
    }
}
