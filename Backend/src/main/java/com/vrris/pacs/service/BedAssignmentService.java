package com.vrris.pacs.service;

import com.vrris.pacs.dto.request.BedAssignRequest;
import com.vrris.pacs.dto.response.BedAssignmentResponse;
import com.vrris.pacs.enums.PatientClass;

import java.util.Optional;

/** Xếp, chuyển và trả giường cho bệnh nhân nội trú. */
public interface BedAssignmentService {

    /**
     * Xếp bệnh nhân vào giường.
     *
     * Bệnh nhân đã nằm đúng giường này: giữ nguyên, không ghi gì thêm. Đang nằm giường khác: chuyển
     * giường (đóng đợt cũ, mở đợt mới). Giường đang có người khác: 409 BED_OCCUPIED.
     */
    BedAssignmentResponse assign(Long bedId, BedAssignRequest request);

    /** Trả giường khi bệnh nhân xuất viện hoặc rời giường. Giường không có người: 409 BED_NOT_OCCUPIED. */
    BedAssignmentResponse release(Long bedId);

    /**
     * Dùng khi chỉ định chuyển sang ngoại trú: trả giường của bệnh nhân CHỈ KHI họ đang nằm đúng giường
     * {@code bedCode} ghi trên chỉ định đó.
     *
     * Đang nằm giường khác hoặc không nằm giường nào: không làm gì (trả Optional rỗng) — giường đó thuộc
     * chỉ định khác, không được trả nhầm. Đây là hệ quả của việc giữ dữ liệu nhất quán, không phải việc
     * "chọn giường", nên KHÔNG đòi quyền xếp giường.
     */
    Optional<BedAssignmentResponse> releaseIfPatientAt(Long patientId, String bedCode);

    /**
     * Dùng khi tạo hoặc sửa chỉ định có chọn buồng và giường: kiểm tra cặp mã (đúng quy tắc đặt tên,
     * tồn tại trong danh mục, buồng thuộc khoa chỉ định, bệnh nhân là nội trú) rồi xếp hoặc chuyển
     * bệnh nhân vào giường đó.
     *
     * Chỉ gọi khi chỉ định THẬT SỰ có buồng hoặc giường; người gọi phải có quyền xếp giường
     * (ADMIN hoặc CLINICIAN).
     */
    BedAssignmentResponse placePatientForOrder(Long patientId, String visitCode, Long orderingDepartmentId,
                                               PatientClass patientClass, String roomCode, String bedCode);
}
