package com.vrris.pacs.rule;

import com.vrris.pacs.enums.StudyStatus;

/**
 * Các bước chuyển trạng thái ca chụp, T2 đến T10.
 *
 * T1 (tạo ca, trạng thái đầu SCHEDULED) không đi qua endpoint chuyển trạng thái nên không có ở đây;
 * lịch sử ghi from_status = NULL cho bước đó.
 *
 * reasonRequired đánh dấu các nhánh ngoại lệ (T4, T8, T9, T10) bắt buộc phải có lý do.
 */
public enum TransitionCode {
    T2(StudyStatus.SCHEDULED, StudyStatus.UNREAD, false),
    T3(StudyStatus.UNREAD, StudyStatus.READING, false),
    T4(StudyStatus.READING, StudyStatus.UNREAD, true),
    T5(StudyStatus.READING, StudyStatus.READ, false),
    T6(StudyStatus.READ, StudyStatus.APPROVING, false),
    T7(StudyStatus.APPROVING, StudyStatus.APPROVED, false),
    T8(StudyStatus.APPROVING, StudyStatus.READING, true),
    T9(StudyStatus.APPROVED, StudyStatus.READING, true),
    T10(StudyStatus.SCHEDULED, StudyStatus.CANCELLED, true);

    private final StudyStatus from;
    private final StudyStatus to;
    private final boolean reasonRequired;

    TransitionCode(StudyStatus from, StudyStatus to, boolean reasonRequired) {
        this.from = from;
        this.to = to;
        this.reasonRequired = reasonRequired;
    }

    public StudyStatus from() {
        return from;
    }

    public StudyStatus to() {
        return to;
    }

    /** true với các nhánh ngoại lệ (T4, T8, T9, T10): bắt buộc lý do không rỗng. */
    public boolean reasonRequired() {
        return reasonRequired;
    }
}
