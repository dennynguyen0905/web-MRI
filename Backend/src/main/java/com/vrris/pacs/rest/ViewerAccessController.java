package com.vrris.pacs.rest;

import com.vrris.pacs.security.ViewerAccessCookie;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Collection;

import static com.vrris.pacs.rest.RestSupport.READ_ROLES;

/**
 * Cổng ảnh (nginx auth_request) hỏi: trình duyệt này có được xem ca này không?
 *
 * Không trả dữ liệu gì, chỉ trả mã trạng thái. Không ghi audit vì được gọi cho từng lát ảnh; dòng audit
 * VIEW_IMAGE đã ghi lúc cấp quyền ở viewer-link.
 */
@RestController
@RequestMapping(ViewerAccessCookie.CHECK_PATH)
@Tag(name = "studies", description = "Quản lý ca chụp")
public class ViewerAccessController {

    static final String STUDY_HEADER = "X-Viewer-Study";

    @GetMapping
    @Operation(summary = "Kiểm quyền xem ảnh cho cổng ảnh")
    @ApiResponse(responseCode = "204", description = "Được xem")
    @ApiResponse(responseCode = "401", description = "Chưa đăng nhập, hoặc phiên đã hết hạn")
    @ApiResponse(responseCode = "403", description = "Ca này chưa được mở từ RIS trong phiên hiện tại")
    @PreAuthorize(READ_ROLES)
    public ResponseEntity<Void> check(@RequestHeader(name = STUDY_HEADER, required = false) String studyInstanceUid,
                                      Authentication authentication) {
        // Không kèm ca nào: file tĩnh của trình xem ảnh, chỉ cần đã đăng nhập.
        boolean allowed = studyInstanceUid == null || studyInstanceUid.isBlank()
                || authentication.getDetails() instanceof Collection<?> studies && studies.contains(studyInstanceUid);
        return ResponseEntity.status(allowed ? HttpStatus.NO_CONTENT : HttpStatus.FORBIDDEN).build();
    }
}
