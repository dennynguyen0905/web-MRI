package com.vrris.pacs.service.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Report;
import com.vrris.pacs.model.Study;

import java.time.Instant;

/**
 * Dữ liệu đã nạp đủ cho một lần in.
 *
 * @param report       báo cáo hiện hành; null khi ca chưa có báo cáo
 * @param reportAuthor họ tên người tạo báo cáo hiện hành, là người ký phần FUNCTIONAL
 * @param snapshot     payload của clinical_snapshot; null khi chỉ định chưa có dữ liệu lâm sàng
 * @param printedBy    họ tên người đang bấm in, chỉ dùng cho dòng "In bởi"
 */
record PrintSource(
        Patient patient,
        Study study,
        ImagingOrder order,
        String departmentName,
        String serviceName,
        String deviceName,
        Report report,
        String reportAuthor,
        JsonNode snapshot,
        String printedBy,
        Instant orderedAt,
        Instant printedAt
) {
}
