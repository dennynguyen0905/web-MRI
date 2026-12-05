package com.vrris.pacs.enums;

/**
 * Bảy trạng thái của một ca chụp.
 *
 * Các bước chuyển hợp lệ giữa chúng được định nghĩa ở TransitionCode / StudyStateMachine.
 * CANCELLED là trạng thái cuối, không có bước chuyển đi.
 */
public enum StudyStatus {
    SCHEDULED,
    UNREAD,
    READING,
    READ,
    APPROVING,
    APPROVED,
    CANCELLED
}
