package com.vrris.pacs.dto.response;

import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;

import java.time.LocalDateTime;

public record AuditLogResponse(
        Long id,
        Long actorUserId,
        String actorUsername,
        AuditAction action,
        AuditEntityType entityType,
        Long entityId,
        Long patientId,
        String beforeValue,
        String afterValue,
        String ipAddress,
        LocalDateTime occurredAt
) {
}
