package com.vrris.pacs.enums;

/**
 * Báo cáo do người viết hay sinh từ bản nháp AI.
 *
 * Hai giá trị AI dành cho giai đoạn sau; hiện tại luôn là MANUAL.
 */
public enum ReportOrigin {
    MANUAL,
    AI_DRAFT,
    AI_DRAFT_EDITED
}
