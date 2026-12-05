package com.vrris.pacs.service;

import com.vrris.pacs.dto.response.DeviceResponse;

import java.util.List;

/** Danh mục máy chụp. */
public interface DeviceService {

    /**
     * Danh sách máy chụp, lọc theo khoa và modality khi có.
     *
     * modality nhận dạng chuỗi thô vì tầng REST không phụ thuộc enums; giá trị không hợp lệ ném
     * ApiException (VALIDATION_ERROR, 400) thay vì dựa vào cơ chế convert tự động của Spring.
     */
    List<DeviceResponse> listDevices(Long departmentId, String modality);
}
