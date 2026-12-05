package com.vrris.pacs.dto.response;

/**
 * File danh sách xuất ra, dạng CSV UTF-8 kèm BOM.
 *
 * patientId có giá trị nếu danh sách xuất chỉ thuộc ĐÚNG MỘT bệnh nhân, null nếu không bệnh nhân nào
 * hoặc nhiều bệnh nhân — khớp quy tắc ghi audit cho hành vi xuất dữ liệu.
 */
public record ExportDocumentResponse(
        String fileName,
        String contentType,
        byte[] content,
        int rowCount,
        Long patientId
) {
}
