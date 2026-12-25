package com.vrris.pacs.rest;

import com.vrris.pacs.dto.response.NeuroViewStatusResponse;
import com.vrris.pacs.service.NeuroViewStatusService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import static com.vrris.pacs.rest.RestSupport.ADMIN_ROLE;

@RestController
@RequestMapping("/admin/neuroview")
@Tag(name = "admin-neuroview", description = "Tình trạng dịch vụ AI NeuroView")
public class AdminNeuroViewController {

    private final NeuroViewStatusService neuroViewStatusService;

    public AdminNeuroViewController(NeuroViewStatusService neuroViewStatusService) {
        this.neuroViewStatusService = neuroViewStatusService;
    }

    @GetMapping(path = "/status", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Dịch vụ NeuroView có đang chạy không, chạy trên phần cứng nào")
    @PreAuthorize(ADMIN_ROLE)
    public NeuroViewStatusResponse getStatus() {
        return neuroViewStatusService.getStatus();
    }
}
