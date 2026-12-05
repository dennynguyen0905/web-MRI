package com.vrris.pacs.dto.response;

/** Kết quả một lần chuyển trạng thái: ca chụp sau khi chuyển, dòng lịch sử vừa ghi, và báo cáo hiện hành. */
public record TransitionResponse(
        StudyResponse study,
        StatusHistoryEntry historyEntry,
        ReportResponse report
) {
    public TransitionResponse(StudyResponse study, StatusHistoryEntry historyEntry) {
        this(study, historyEntry, null);
    }
}
