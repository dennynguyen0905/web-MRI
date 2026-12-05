package com.vrris.pacs.service;

import com.vrris.pacs.dto.request.ConflictResolutionRequest;
import com.vrris.pacs.dto.response.IdentityConflictPageResponse;
import com.vrris.pacs.dto.response.IdentityConflictResponse;
import com.vrris.pacs.enums.ConflictResolution;
import com.vrris.pacs.enums.ConflictSource;

import java.time.LocalDateTime;

/** Tra cứu và xử lý các bản ghi lệch dữ liệu giữa HIS và RIS. */
public interface IdentityConflictService {

    /**
     * Tra cứu danh sách lệch dữ liệu, có phân trang và sắp xếp.
     *
     * Tham số null nghĩa là không lọc theo điều kiện đó; page, pageSize, sort null thì dùng mặc định.
     */
    IdentityConflictPageResponse search(ConflictResolution resolution, ConflictSource source, String fieldName,
                                         Long patientId, LocalDateTime detectedFrom, LocalDateTime detectedTo,
                                         Integer page, Integer pageSize, String sort);

    /** Chi tiết một bản ghi lệch dữ liệu. Không tìm thấy: 404 IDENTITY_CONFLICT_NOT_FOUND. */
    IdentityConflictResponse getById(Long id);

    /**
     * Xử lý một bản ghi lệch dữ liệu: giữ giá trị của RIS, lấy giá trị của HIS, hoặc nhập tay giá trị mới.
     * Hai cách sau sẽ ghi giá trị mới vào bệnh nhân.
     *
     * Bản ghi không còn ở trạng thái PENDING: 409 IDENTITY_CONFLICT_ALREADY_RESOLVED.
     * resolution là PENDING, hoặc MANUAL_EDIT mà thiếu manualValue: 400 VALIDATION_ERROR.
     * Bản ghi chưa gắn với bệnh nhân nào, trường không được hỗ trợ áp dụng tự động, hoặc giá trị mới
     * không hợp lệ với trường đó: 422.
     */
    IdentityConflictResponse resolve(Long id, ConflictResolutionRequest request);
}
