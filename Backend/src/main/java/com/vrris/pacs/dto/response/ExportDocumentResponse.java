package com.vrris.pacs.dto.response;

import java.util.Arrays;
import java.util.Objects;

/**
 * File danh sách xuất ra, dạng CSV UTF-8 kèm BOM.
 *
 * patientId có giá trị nếu danh sách xuất chỉ thuộc ĐÚNG MỘT bệnh nhân, null nếu không bệnh nhân nào
 * hoặc nhiều bệnh nhân — khớp quy tắc ghi audit cho hành vi xuất dữ liệu.
 *
 * <p>Record chứa mảng byte nên tự viết equals/hashCode/toString: bản mặc định của record so mảng theo
 * tham chiếu và in địa chỉ mảng thay vì nội dung.
 */
public record ExportDocumentResponse(
        String fileName,
        String contentType,
        byte[] content,
        int rowCount,
        Long patientId
) {

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof ExportDocumentResponse other)) {
            return false;
        }
        return rowCount == other.rowCount
                && Objects.equals(fileName, other.fileName)
                && Objects.equals(contentType, other.contentType)
                && Objects.equals(patientId, other.patientId)
                && Arrays.equals(content, other.content);
    }

    @Override
    public int hashCode() {
        return 31 * Objects.hash(fileName, contentType, rowCount, patientId) + Arrays.hashCode(content);
    }

    /** Không in nội dung file (có thể lớn, có dữ liệu bệnh nhân), chỉ in độ dài. */
    @Override
    public String toString() {
        return "ExportDocumentResponse[fileName=" + fileName + ", contentType=" + contentType
                + ", rowCount=" + rowCount + ", patientId=" + patientId
                + ", content=" + (content == null ? "null" : content.length + " bytes") + "]";
    }
}
