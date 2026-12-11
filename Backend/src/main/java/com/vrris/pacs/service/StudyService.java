package com.vrris.pacs.service;

import com.vrris.pacs.dto.request.StudyCreateRequest;
import com.vrris.pacs.dto.request.StudyUpdateRequest;
import com.vrris.pacs.dto.request.WorklistFilterRequest;
import com.vrris.pacs.dto.response.StatusCountsResponse;
import com.vrris.pacs.dto.response.StudyDetailResponse;
import com.vrris.pacs.dto.response.StudyPageResponse;
import com.vrris.pacs.dto.response.StudyResponse;
import com.vrris.pacs.dto.response.ViewerLinkResponse;

import java.util.List;

/** Worklist, chi tiết, tạo và sửa ca chụp, deep-link xem ảnh. Chuyển trạng thái ở StudyTransitionService. */
public interface StudyService {

    /**
     * Worklist ca chụp, có phân trang và sắp xếp. Mọi trường null hoặc rỗng của bộ lọc nghĩa là không
     * lọc theo điều kiện đó.
     *
     * tab: PENDING chỉ lấy SCHEDULED, DONE lấy các trạng thái còn lại, null lấy cả hai; kết hợp AND với
     * status nếu cả hai cùng có. timeField chọn cột thời gian áp cho dateFrom/dateTo (mặc định
     * SCHEDULED, cả hai mốc đều gồm ngày biên). departmentId tự động gồm cả nhánh khoa con.
     * Giá trị enum sai: ApiException (VALIDATION_ERROR, 400).
     */
    StudyPageResponse search(WorklistFilterRequest filter, Integer page, Integer pageSize, String sort);

    /**
     * Đếm số ca theo từng trạng thái, dùng CÙNG bộ điều kiện lọc với search() nhưng BỎ QUA tab, status,
     * page, pageSize và sort.
     *
     * Chuẩn hóa bộ lọc theo đúng một nhánh code với search(), nên hai endpoint không thể lệch nhau.
     * Trạng thái không có ca nào vẫn trả 0, không thiếu khóa trong kết quả.
     */
    StatusCountsResponse getStatusCounts(WorklistFilterRequest filter);

    /**
     * Chi tiết một ca chụp: ghép thêm bệnh nhân, chỉ định, dịch vụ, máy chụp (có thể null) và báo cáo
     * hiện hành (có thể null) vào các trường của StudyResponse.
     *
     * Số lượng truy vấn CỐ ĐỊNH, không phụ thuộc kích thước danh sách nào (không N+1).
     * Không tìm thấy: 404 STUDY_NOT_FOUND.
     */
    StudyDetailResponse getDetailById(Long id);

    /**
     * Sinh deep-link mở ảnh ca chụp trên OHIF Viewer.
     *
     * Không tìm thấy ca: 404 STUDY_NOT_FOUND. Ca chưa có ảnh trong PACS: 422 STUDY_NO_DICOM_IMAGE.
     */
    ViewerLinkResponse getViewerLink(Long id);

    /** Dùng nội bộ để ghép danh sách ca chụp vào response của chỉ định; không tự ghi audit riêng. */
    List<StudyResponse> listByOrderId(Long orderId);

    /**
     * Thêm một ca chụp vào chỉ định đã có. Trạng thái luôn là SCHEDULED; accession_number sinh tự động
     * và nguyên tử.
     *
     * Hết số trong ngày: 409 ACCESSION_SEQUENCE_EXHAUSTED. Không tìm thấy chỉ định:
     * 404 IMAGING_ORDER_NOT_FOUND. serviceItemId hoặc deviceId không tồn tại:
     * 422 (STUDY_SERVICE_ITEM_NOT_FOUND / STUDY_DEVICE_NOT_FOUND).
     */
    StudyResponse addToOrder(Long orderId, StudyCreateRequest request);

    /**
     * Sửa thông tin ca chụp; trường null trong request được bỏ qua.
     *
     * Chỉ TECHNICIAN được đặt studyInstanceUid (ADMIN không, từ 2026-12-11), vai trò khác đặt trường này sẽ bị chặn 403.
     * Ca đã APPROVED hoặc CANCELLED: 409 STUDY_NOT_EDITABLE — danh sách trạng thái được phép sửa
     * CHƯA được nhóm chốt, hiện tạm chặn hai trạng thái cuối. studyInstanceUid đã gán cho ca khác:
     * 409 STUDY_INSTANCE_UID_DUPLICATE.
     */
    StudyResponse update(Long id, StudyUpdateRequest request);
}
