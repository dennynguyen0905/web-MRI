package com.vrris.pacs.service;

import com.vrris.pacs.dto.request.ImagingOrderCreateRequest;
import com.vrris.pacs.dto.request.ImagingOrderUpdateRequest;
import com.vrris.pacs.dto.response.ClinicalSnapshotResponse;
import com.vrris.pacs.dto.response.ImagingOrderPageResponse;
import com.vrris.pacs.dto.response.ImagingOrderResponse;

/** Tra cứu, tạo, sửa chỉ định chụp và đọc dữ liệu lâm sàng kèm theo. */
public interface ImagingOrderService {

    /**
     * Tra cứu chỉ định chụp, có phân trang và sắp xếp; mỗi chỉ định kèm danh sách ca chụp con.
     *
     * Tham số null nghĩa là không lọc theo điều kiện đó; page, pageSize, sort null thì dùng mặc định.
     */
    ImagingOrderPageResponse search(Long patientId, String orderCode, String visitCode,
                                     Integer page, Integer pageSize, String sort);

    /** Chi tiết một chỉ định, kèm các ca chụp con. Không tìm thấy: 404 IMAGING_ORDER_NOT_FOUND. */
    ImagingOrderResponse getById(Long id);

    /**
     * Tạo chỉ định chụp nhập tay, kèm ít nhất một ca chụp ở trạng thái SCHEDULED. order_code sinh tự động.
     *
     * Nếu chỉ định có chọn buồng và giường thì xếp bệnh nhân vào giường đó trong cùng giao dịch.
     * patientId hoặc orderingDepartmentId không tồn tại: 422 (IMAGING_ORDER_PATIENT_NOT_FOUND /
     * IMAGING_ORDER_DEPARTMENT_NOT_FOUND) — lỗi khóa ngoại trong body trả 422, không trả 404.
     */
    ImagingOrderResponse create(ImagingOrderCreateRequest request);

    /**
     * Sửa chỉ định; trường null trong request được bỏ qua.
     *
     * Gửi giường mới nghĩa là chuyển giường. Chuyển sang ngoại trú thì giường được trả và buồng/giường
     * trên chỉ định bị xóa. Không tìm thấy: 404 IMAGING_ORDER_NOT_FOUND.
     */
    ImagingOrderResponse update(Long id, ImagingOrderUpdateRequest request);

    /**
     * Dữ liệu lâm sàng đã chụp lại của một chỉ định.
     *
     * Chỉ định không tồn tại: 404 IMAGING_ORDER_NOT_FOUND. Chỉ định có nhưng chưa có dữ liệu lâm sàng:
     * 404 CLINICAL_SNAPSHOT_NOT_FOUND. CLINICIAN gọi chỉ định không phải do mình chỉ định: 403 FORBIDDEN.
     */
    ClinicalSnapshotResponse getClinicalSnapshot(Long orderId);
}
