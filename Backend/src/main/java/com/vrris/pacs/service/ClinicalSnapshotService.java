package com.vrris.pacs.service;

import com.vrris.pacs.dto.request.ClinicalSnapshotUpdateRequest;
import com.vrris.pacs.dto.response.ClinicalSnapshotResponse;
import com.vrris.pacs.dto.response.ClinicalSnapshotVersionResponse;
import com.vrris.pacs.dto.response.ClinicalSnapshotVersionSummaryResponse;

import java.util.List;

/** Sửa thông tin lâm sàng của chỉ định và xem lịch sử phiên bản (đọc hiện hành vẫn ở ImagingOrderService). */
public interface ClinicalSnapshotService {

    /**
     * Ghi một phiên bản mới của dữ liệu lâm sàng (hoặc tạo mới nếu chỉ định chưa có, khi baseVersion = 0).
     *
     * 404 IMAGING_ORDER_NOT_FOUND nếu không có chỉ định. 403 FORBIDDEN nếu CLINICIAN gọi chỉ định không phải do
     * mình chỉ định. 409 CLINICAL_SNAPSHOT_VERSION_CONFLICT nếu baseVersion khác phiên bản hiện hành.
     * Phần "functional" và mọi khóa khác trong payload cũ được giữ nguyên.
     */
    ClinicalSnapshotResponse update(Long orderId, ClinicalSnapshotUpdateRequest request);

    /** Lịch sử phiên bản, mới nhất trước. 404 CLINICAL_SNAPSHOT_NOT_FOUND nếu chỉ định chưa có dữ liệu lâm sàng. */
    List<ClinicalSnapshotVersionSummaryResponse> listVersions(Long orderId);

    /** Một phiên bản cụ thể kèm payload. 404 CLINICAL_SNAPSHOT_VERSION_NOT_FOUND nếu không có số phiên bản đó. */
    ClinicalSnapshotVersionResponse getVersion(Long orderId, int versionNo);
}
