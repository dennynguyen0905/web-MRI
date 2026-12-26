package com.vrris.pacs.enums;

/**
 * Nguồn phát hiện lệch dữ liệu: HIS là do đối chiếu với HIS; MANUAL là không từ HIS (người dùng nhập tay, hoặc
 * định danh lệch khi tải ảnh DICOM lên).
 */
public enum ConflictSource {
    HIS,
    MANUAL
}
