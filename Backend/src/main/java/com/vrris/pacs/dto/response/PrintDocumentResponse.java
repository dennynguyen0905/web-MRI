package com.vrris.pacs.dto.response;

import java.util.Arrays;
import java.util.Objects;

/**
 * Một file PDF đã dựng xong.
 *
 * <p>Record chứa mảng byte nên tự viết equals/hashCode/toString: bản mặc định của record so mảng theo
 * tham chiếu và in địa chỉ mảng thay vì nội dung.
 *
 * @param fileName    tên file gợi ý cho trình duyệt khi tải về
 * @param contentType trong phạm vi này luôn là application/pdf
 * @param content     nội dung file
 */
public record PrintDocumentResponse(String fileName, String contentType, byte[] content) {

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof PrintDocumentResponse other)) {
            return false;
        }
        return Objects.equals(fileName, other.fileName)
                && Objects.equals(contentType, other.contentType)
                && Arrays.equals(content, other.content);
    }

    @Override
    public int hashCode() {
        return 31 * Objects.hash(fileName, contentType) + Arrays.hashCode(content);
    }

    /** Không in nội dung file (có thể lớn, có dữ liệu bệnh nhân), chỉ in độ dài. */
    @Override
    public String toString() {
        return "PrintDocumentResponse[fileName=" + fileName + ", contentType=" + contentType
                + ", content=" + (content == null ? "null" : content.length + " bytes") + "]";
    }
}
