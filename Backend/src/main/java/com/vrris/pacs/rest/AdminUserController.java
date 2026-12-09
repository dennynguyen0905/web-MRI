package com.vrris.pacs.rest;

import com.vrris.pacs.dto.request.AdminPasswordResetRequest;
import com.vrris.pacs.dto.request.AdminUserCreateRequest;
import com.vrris.pacs.dto.request.AdminUserUpdateRequest;
import com.vrris.pacs.dto.response.AdminUserResponse;
import com.vrris.pacs.service.AdminUserService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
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

import java.util.List;

import static com.vrris.pacs.rest.RestSupport.ADMIN_ROLE;

@RestController
@RequestMapping("/admin/users")
@Tag(name = "admin-users", description = "Quản trị tài khoản và phân quyền RBAC")
public class AdminUserController {

    private final AdminUserService adminUserService;

    public AdminUserController(AdminUserService adminUserService) {
        this.adminUserService = adminUserService;
    }

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Danh sách toàn bộ tài khoản nhân sự")
    @PreAuthorize(ADMIN_ROLE)
    public List<AdminUserResponse> listUsers(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String role,
            @RequestParam(name = "department_id", required = false) Long departmentId,
            @RequestParam(name = "is_active", required = false) Boolean isActive
    ) {
        return adminUserService.listUsers(q, role, departmentId, isActive);
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Tạo tài khoản nhân sự mới")
    @PreAuthorize(ADMIN_ROLE)
    public AdminUserResponse createUser(@Valid @RequestBody AdminUserCreateRequest request) {
        return adminUserService.createUser(request);
    }

    @PatchMapping(path = "/{id}", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Cập nhật thông tin, vai trò hoặc khóa/mở khóa tài khoản")
    @PreAuthorize(ADMIN_ROLE)
    public AdminUserResponse updateUser(@PathVariable Long id, @Valid @RequestBody AdminUserUpdateRequest request) {
        return adminUserService.updateUser(id, request);
    }

    @PostMapping(path = "/{id}/reset-password", consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Đặt lại mật khẩu cho tài khoản")
    @PreAuthorize(ADMIN_ROLE)
    public void resetPassword(@PathVariable Long id, @Valid @RequestBody AdminPasswordResetRequest request) {
        adminUserService.resetPassword(id, request);
    }
}
