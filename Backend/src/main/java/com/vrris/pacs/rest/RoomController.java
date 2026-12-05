package com.vrris.pacs.rest;

import com.vrris.pacs.dto.response.BedResponse;
import com.vrris.pacs.dto.response.RoomResponse;
import com.vrris.pacs.service.RoomService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

import static com.vrris.pacs.rest.RestSupport.READ_ROLES;

@RestController
@RequestMapping("/rooms")
@Tag(name = "reference-data", description = "Khoa, may, danh muc dich vu, buong, giuong")
public class RoomController {

    private final RoomService roomService;

    public RoomController(RoomService roomService) {
        this.roomService = roomService;
    }

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Danh sach buong (cho dropdown Khoa -> Buong)")
    @ApiResponse(responseCode = "200", description = "Buong dang dung, kem co is_full")
    @PreAuthorize(READ_ROLES)
    public List<RoomResponse> listRooms(
            @RequestParam(name = "department_id", required = false) Long departmentId,
            @RequestParam(name = "available_only", defaultValue = "false") boolean availableOnly
    ) {
        return roomService.listRooms(departmentId, availableOnly);
    }

    @GetMapping(path = "/{roomId}/beds", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "Danh sach giuong cua mot buong (cho dropdown Buong -> Giuong)")
    @ApiResponse(responseCode = "200", description = "Giuong dang dung, kem co is_occupied")
    @PreAuthorize(READ_ROLES)
    public List<BedResponse> listBeds(
            @PathVariable Long roomId,
            @RequestParam(name = "available_only", defaultValue = "false") boolean availableOnly
    ) {
        return roomService.listBeds(roomId, availableOnly);
    }
}
