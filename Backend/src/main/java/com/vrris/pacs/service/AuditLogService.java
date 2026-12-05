package com.vrris.pacs.service;

import com.vrris.pacs.dto.response.AuditLogPageResponse;

import java.time.LocalDateTime;

/** Tra cứu audit_log cho màn hình quản trị. */
public interface AuditLogService {

    /**
     * Tra cứu audit_log theo nhiều điều kiện lọc; tham số null nghĩa là không lọc theo điều kiện đó.
     * action hoặc entityType không thuộc enum tương ứng sẽ bị từ chối với lỗi 400.
     */
    AuditLogPageResponse search(Long patientId, Long actorUserId, String action, String entityType,
                                 Long entityId, LocalDateTime occurredFrom, LocalDateTime occurredTo,
                                 Integer page, Integer pageSize);
}
