package com.vrris.pacs.dao;

import com.vrris.pacs.enums.ConflictResolution;
import com.vrris.pacs.enums.ConflictSource;
import com.vrris.pacs.model.IdentityConflict;

import java.time.LocalDateTime;
import java.util.List;

public interface IdentityConflictDao extends BaseDao<IdentityConflict, Long> {

    SearchResult search(SearchCriteria criteria);

    /** Điều kiện tìm bản ghi lệch dữ liệu; mọi tham số lọc bằng null nghĩa là không lọc theo điều kiện đó. */
    record SearchCriteria(ConflictResolution resolution, ConflictSource source, String fieldName, Long patientId,
                           LocalDateTime detectedFrom, LocalDateTime detectedTo,
                           int page, int pageSize, String sortField, boolean ascending) {
    }

    record SearchResult(List<IdentityConflict> items, long total) {
    }
}
