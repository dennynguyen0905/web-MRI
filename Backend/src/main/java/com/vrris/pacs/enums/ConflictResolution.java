package com.vrris.pacs.enums;

/** Cách xử lý một bản ghi lệch dữ liệu HIS/RIS (cột identity_conflict.resolution). */
public enum ConflictResolution {
    PENDING,
    KEEP_RIS,
    TAKE_HIS,
    MANUAL_EDIT
}
