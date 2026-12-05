package com.vrris.pacs.rest;

import com.vrris.pacs.dto.response.WardRoomResponse;
import com.vrris.pacs.service.WardRoomService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

import static com.vrris.pacs.rest.RestSupport.READ_ROLES;

@RestController
@RequestMapping("/rooms")
@Tag(name = "reference-data", description = "Khoa, may, danh muc dich vu")
public class WardRoomController {

    private final WardRoomService wardRoomService;

    public WardRoomController(WardRoomService wardRoomService) {
        this.wardRoomService = wardRoomService;
    }

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Danh muc buong benh (kem giuong), loc theo khoa")
    @ApiResponse(responseCode = "200", description = "Danh sach buong, moi buong kem danh sach giuong")
    @PreAuthorize(READ_ROLES)
    public List<WardRoomResponse> listRooms(
            @RequestParam(name = "department_id", required = false) Long departmentId) {
        return wardRoomService.listRooms(departmentId);
    }
}
