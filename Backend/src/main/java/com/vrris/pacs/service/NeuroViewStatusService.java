package com.vrris.pacs.service;

import com.vrris.pacs.dto.response.NeuroViewStatusResponse;

/** Tình trạng dịch vụ AI NeuroView, cho thẻ "Sức khỏe hệ thống" của trang quản trị. */
public interface NeuroViewStatusService {

    NeuroViewStatusResponse getStatus();
}
