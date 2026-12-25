package com.vrris.pacs.service.impl;

import com.vrris.pacs.dto.response.NeuroViewStatusResponse;
import com.vrris.pacs.integration.NeuroViewGateway;
import com.vrris.pacs.service.NeuroViewStatusService;
import org.springframework.stereotype.Service;

/** Không ghi audit: chỉ đọc tình trạng máy chủ, không chạm dữ liệu bệnh nhân. */
@Service
public class NeuroViewStatusServiceImpl implements NeuroViewStatusService {

    private final NeuroViewGateway neuroViewGateway;

    public NeuroViewStatusServiceImpl(NeuroViewGateway neuroViewGateway) {
        this.neuroViewGateway = neuroViewGateway;
    }

    @Override
    public NeuroViewStatusResponse getStatus() {
        NeuroViewGateway.Status s = neuroViewGateway.fetchStatus();
        return new NeuroViewStatusResponse(s.ready(), s.runningJob(), s.device(), s.deviceName(), s.vramGb());
    }
}
