package com.vrris.pacs.enums;

/** Tình trạng đồng bộ một chỉ định với HIS (cột imaging_order.sync_status). */
public enum SyncStatus {
    NOT_SYNCED,
    SYNCED,
    RESULT_SENT,
    FAILED
}
