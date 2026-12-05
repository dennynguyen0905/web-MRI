package com.vrris.pacs.dto.response;

/** Deep-link mở ảnh của một ca chụp trên OHIF Viewer. */
public record ViewerLinkResponse(
        Long studyId,
        Long patientId,
        String studyInstanceUid,
        String viewerUrl
) {
}
