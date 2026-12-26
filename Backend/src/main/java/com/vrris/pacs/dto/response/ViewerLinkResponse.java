package com.vrris.pacs.dto.response;

/** Deep-link mở ảnh của một ca chụp trên trình xem (OHIF hoặc NeuroView Viewer, tùy cấu hình app.ohif.*). */
public record ViewerLinkResponse(
        Long studyId,
        Long patientId,
        String studyInstanceUid,
        String viewerUrl
) {
}
