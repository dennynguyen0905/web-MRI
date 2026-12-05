package com.vrris.pacs.dto.response;

/**
 * Một file PDF đã dựng xong.
 *
 * @param fileName    tên file gợi ý cho trình duyệt khi tải về
 * @param contentType trong phạm vi này luôn là application/pdf
 * @param content     nội dung file
 */
public record PrintDocumentResponse(String fileName, String contentType, byte[] content) {
}
