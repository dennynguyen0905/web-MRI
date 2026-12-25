package com.vrris.pacs.dto.request;

import java.io.IOException;
import java.io.InputStream;

/**
 * Một file người dùng chọn khi tải ảnh lên, tách khỏi MultipartFile của Spring để tầng service không
 * phụ thuộc tầng web. Nội dung mở bằng {@link #content()} mỗi lần cần đọc, không giữ cả file trong bộ nhớ.
 */
public record ImageUploadFile(String filename, long size, ContentSupplier content) {

    /** Mở luồng đọc nội dung file; người gọi tự đóng luồng. */
    @FunctionalInterface
    public interface ContentSupplier {
        InputStream open() throws IOException;
    }
}
