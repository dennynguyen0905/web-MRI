package com.vrris.pacs.service;

import com.vrris.pacs.dto.request.TransitionRequest;
import com.vrris.pacs.dto.response.StatusHistoryEntry;
import com.vrris.pacs.dto.response.TransitionResponse;

import java.util.List;

/** Chuyển trạng thái ca chụp (T2..T10) và đọc lịch sử chuyển trạng thái. */
public interface StudyTransitionService {

    /**
     * Chuyển ca chụp sang trạng thái mới.
     *
     * Cặp (trạng thái hiện tại, trạng thái mới) không hợp lệ: 409 INVALID_TRANSITION. Luật vai trò và
     * điều kiện nghiệp vụ nằm ở TransitionPolicy; vi phạm thì ném ApiException 403, 409 hoặc 422.
     * Hai yêu cầu đồng thời trên cùng một ca: yêu cầu commit sau thất bại vì khóa lạc quan.
     */
    TransitionResponse transition(Long id, TransitionRequest request);

    /** Lịch sử chuyển trạng thái của một ca, kèm tên người thực hiện từng bước. */
    List<StatusHistoryEntry> listStatusHistory(Long studyId);
}
