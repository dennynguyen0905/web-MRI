package com.vrris.pacs.service;

import com.vrris.pacs.dto.response.ServiceItemResponse;

import java.util.List;

/** Danh mục dịch vụ chụp. */
public interface ServiceItemService {

    /** Danh sách dịch vụ chụp, lọc theo modality khi có. modality nhận chuỗi thô, sai thì trả 400. */
    List<ServiceItemResponse> listServiceItems(String modality);
}
