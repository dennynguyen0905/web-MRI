package com.vrris.pacs.rest;

import com.vrris.pacs.dto.request.AdminBedCreateRequest;
import com.vrris.pacs.dto.request.AdminBedUpdateRequest;
import com.vrris.pacs.dto.request.AdminDepartmentCreateRequest;
import com.vrris.pacs.dto.request.AdminDepartmentUpdateRequest;
import com.vrris.pacs.dto.request.AdminDeviceCreateRequest;
import com.vrris.pacs.dto.request.AdminDeviceUpdateRequest;
import com.vrris.pacs.dto.request.AdminRoomCreateRequest;
import com.vrris.pacs.dto.request.AdminRoomUpdateRequest;
import com.vrris.pacs.dto.request.AdminServiceItemCreateRequest;
import com.vrris.pacs.dto.request.AdminServiceItemUpdateRequest;
import com.vrris.pacs.dto.response.AdminBedOverviewResponse;
import com.vrris.pacs.dto.response.AdminDepartmentResponse;
import com.vrris.pacs.dto.response.AdminDeviceResponse;
import com.vrris.pacs.dto.response.AdminRoomOverviewResponse;
import com.vrris.pacs.dto.response.AdminServiceItemResponse;
import com.vrris.pacs.service.AdminCatalogService;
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
@RequestMapping("/admin")
@Tag(name = "admin-catalogs", description = "Quản trị danh mục khoa, máy chụp, dịch vụ và buồng/giường")
public class AdminCatalogController {

    private final AdminCatalogService adminCatalogService;

    public AdminCatalogController(AdminCatalogService adminCatalogService) {
        this.adminCatalogService = adminCatalogService;
    }

    @GetMapping(path = "/departments", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Toàn bộ danh mục khoa và nhóm (kể cả ngừng dùng)")
    @PreAuthorize(ADMIN_ROLE)
    public List<AdminDepartmentResponse> listDepartments() {
        return adminCatalogService.listDepartments();
    }

    @PostMapping(path = "/departments", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Thêm mới khoa hoặc nhóm chuyên môn")
    @PreAuthorize(ADMIN_ROLE)
    public AdminDepartmentResponse createDepartment(@Valid @RequestBody AdminDepartmentCreateRequest request) {
        return adminCatalogService.createDepartment(request);
    }

    @PatchMapping(path = "/departments/{id}", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Cập nhật khoa hoặc nhóm chuyên môn")
    @PreAuthorize(ADMIN_ROLE)
    public AdminDepartmentResponse updateDepartment(@PathVariable Long id,
                                                    @Valid @RequestBody AdminDepartmentUpdateRequest request) {
        return adminCatalogService.updateDepartment(id, request);
    }

    @GetMapping(path = "/devices", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Toàn bộ thiết bị / máy chụp CĐHA")
    @PreAuthorize(ADMIN_ROLE)
    public List<AdminDeviceResponse> listDevices() {
        return adminCatalogService.listDevices();
    }

    @PostMapping(path = "/devices", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Thêm mới máy chụp CĐHA")
    @PreAuthorize(ADMIN_ROLE)
    public AdminDeviceResponse createDevice(@Valid @RequestBody AdminDeviceCreateRequest request) {
        return adminCatalogService.createDevice(request);
    }

    @PatchMapping(path = "/devices/{id}", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Cập nhật máy chụp hoặc chuyển trạng thái bảo trì")
    @PreAuthorize(ADMIN_ROLE)
    public AdminDeviceResponse updateDevice(@PathVariable Long id,
                                            @Valid @RequestBody AdminDeviceUpdateRequest request) {
        return adminCatalogService.updateDevice(id, request);
    }

    @GetMapping(path = "/service-items", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Toàn bộ danh mục dịch vụ kỹ thuật CĐHA")
    @PreAuthorize(ADMIN_ROLE)
    public List<AdminServiceItemResponse> listServiceItems() {
        return adminCatalogService.listServiceItems();
    }

    @PostMapping(path = "/service-items", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Thêm mới dịch vụ kỹ thuật CĐHA")
    @PreAuthorize(ADMIN_ROLE)
    public AdminServiceItemResponse createServiceItem(@Valid @RequestBody AdminServiceItemCreateRequest request) {
        return adminCatalogService.createServiceItem(request);
    }

    @PatchMapping(path = "/service-items/{id}", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Cập nhật dịch vụ kỹ thuật CĐHA")
    @PreAuthorize(ADMIN_ROLE)
    public AdminServiceItemResponse updateServiceItem(@PathVariable Long id,
                                                      @Valid @RequestBody AdminServiceItemUpdateRequest request) {
        return adminCatalogService.updateServiceItem(id, request);
    }

    @GetMapping(path = "/rooms", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Sơ đồ tổng quan buồng và giường nội trú")
    @PreAuthorize(ADMIN_ROLE)
    public List<AdminRoomOverviewResponse> listRoomsOverview(
            @RequestParam(name = "department_id", required = false) Long departmentId
    ) {
        return adminCatalogService.listRoomsOverview(departmentId);
    }

    @PostMapping(path = "/rooms", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Thêm mới buồng nội trú và giường ban đầu")
    @PreAuthorize(ADMIN_ROLE)
    public AdminRoomOverviewResponse createRoom(@Valid @RequestBody AdminRoomCreateRequest request) {
        return adminCatalogService.createRoom(request);
    }

    @PatchMapping(path = "/rooms/{id}", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Cập nhật buồng nội trú")
    @PreAuthorize(ADMIN_ROLE)
    public AdminRoomOverviewResponse updateRoom(@PathVariable Long id,
                                                @Valid @RequestBody AdminRoomUpdateRequest request) {
        return adminCatalogService.updateRoom(id, request);
    }

    @PostMapping(path = "/rooms/{roomId}/beds", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Thêm giường mới vào buồng nội trú")
    @PreAuthorize(ADMIN_ROLE)
    public AdminBedOverviewResponse createBed(@PathVariable Long roomId,
                                              @Valid @RequestBody AdminBedCreateRequest request) {
        return adminCatalogService.createBed(roomId, request);
    }

    @PatchMapping(path = "/beds/{id}", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Cập nhật trạng thái hoạt động / bảo trì giường nội trú")
    @PreAuthorize(ADMIN_ROLE)
    public AdminBedOverviewResponse updateBed(@PathVariable Long id,
                                              @Valid @RequestBody AdminBedUpdateRequest request) {
        return adminCatalogService.updateBed(id, request);
    }
}
