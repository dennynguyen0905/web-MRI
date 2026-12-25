package com.vrris.pacs.dto.response;

/** Tình trạng dịch vụ AI NeuroView ở trang quản trị; runningJob vắng mặt khi dịch vụ đang rảnh. */
public record NeuroViewStatusResponse(
        boolean ready,
        String runningJob,
        String device,
        String deviceName,
        Double vramGb
) {
}
