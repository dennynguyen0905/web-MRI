package com.vrris.pacs.service;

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

import java.util.List;

/** Quản trị danh mục gốc: khoa/nhóm, máy chụp CĐHA, dịch vụ kỹ thuật và buồng/giường nội trú. */
public interface AdminCatalogService {

    List<AdminDepartmentResponse> listDepartments();

    AdminDepartmentResponse createDepartment(AdminDepartmentCreateRequest request);

    AdminDepartmentResponse updateDepartment(Long id, AdminDepartmentUpdateRequest request);

    List<AdminDeviceResponse> listDevices();

    AdminDeviceResponse createDevice(AdminDeviceCreateRequest request);

    AdminDeviceResponse updateDevice(Long id, AdminDeviceUpdateRequest request);

    List<AdminServiceItemResponse> listServiceItems();

    AdminServiceItemResponse createServiceItem(AdminServiceItemCreateRequest request);

    AdminServiceItemResponse updateServiceItem(Long id, AdminServiceItemUpdateRequest request);

    List<AdminRoomOverviewResponse> listRoomsOverview(Long departmentId);

    AdminRoomOverviewResponse createRoom(AdminRoomCreateRequest request);

    AdminRoomOverviewResponse updateRoom(Long id, AdminRoomUpdateRequest request);

    AdminBedOverviewResponse createBed(Long roomId, AdminBedCreateRequest request);

    AdminBedOverviewResponse updateBed(Long id, AdminBedUpdateRequest request);
}
