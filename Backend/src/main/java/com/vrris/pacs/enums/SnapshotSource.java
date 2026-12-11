package com.vrris.pacs.enums;

/**
 * Nguồn của dữ liệu lâm sàng (cột clinical_snapshot.source): nạp sẵn (seed), lấy từ HIS, hoặc có người nhập/sửa
 * trong RIS (MANUAL, từ V15).
 */
public enum SnapshotSource {
    SEED,
    HIS,
    MANUAL
}
