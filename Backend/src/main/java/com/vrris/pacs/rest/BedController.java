package com.vrris.pacs.rest;

import com.vrris.pacs.dto.request.BedAssignRequest;
import com.vrris.pacs.dto.response.BedAssignmentResponse;
import com.vrris.pacs.service.BedAssignmentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import static com.vrris.pacs.rest.RestSupport.BED_ROLES;

@RestController
@RequestMapping("/beds")
@Tag(name = "beds", description = "Xếp, chuyển, trả giường")
public class BedController {

    private final BedAssignmentService bedAssignmentService;

    public BedController(BedAssignmentService bedAssignmentService) {
        this.bedAssignmentService = bedAssignmentService;
    }

    @PostMapping(path = "/{bedId}/assignments", consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Xếp bệnh nhân vào giường, hoặc chuyển giường")
    @ApiResponse(responseCode = "200", description = "Đợt nằm hiện tại của bệnh nhân tại giường này")
    @PreAuthorize(BED_ROLES)
    public BedAssignmentResponse assign(@PathVariable Long bedId, @Valid @RequestBody BedAssignRequest request) {
        return bedAssignmentService.assign(bedId, request);
    }

    @PostMapping(path = "/{bedId}/release", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Trả giường khi bệnh nhân xuất viện hoặc rời giường")
    @ApiResponse(responseCode = "200", description = "Đợt nằm vừa đóng, đã có thời điểm trả giường")
    @PreAuthorize(BED_ROLES)
    public BedAssignmentResponse release(@PathVariable Long bedId) {
        return bedAssignmentService.release(bedId);
    }
}
