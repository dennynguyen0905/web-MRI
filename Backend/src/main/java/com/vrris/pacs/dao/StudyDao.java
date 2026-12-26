package com.vrris.pacs.dao;

import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.enums.PatientClass;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.enums.WorklistTimeField;
import com.vrris.pacs.model.Study;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

public interface StudyDao extends BaseDao<Study, Long> {

    Optional<Study> findByAccessionNumber(String accessionNumber);

    /** Danh sách ca chụp của một chỉ định. */
    List<Study> findByOrderId(Long orderId);

    /**
     * Ca chụp của nhiều chỉ định trong MỘT truy vấn, theo id tăng dần; danh sách rỗng thì không truy vấn.
     *
     * Tầng service tự nhóm theo {@code orderId}.
     */
    List<Study> findByOrderIds(Collection<Long> orderIds);

    /** Đếm số ca có accession_number bắt đầu bằng tiền tố (service cấp số qua DailySequenceDao). */
    long countByAccessionNumberStartingWith(String prefix);

    SearchResult search(SearchCriteria criteria);

    /**
     * Đếm số ca theo từng trạng thái, dùng CÙNG bộ điều kiện lọc với search() trừ phần trạng thái,
     * phân trang và sắp xếp — vì vậy nhận FilterCriteria chứ không nhận SearchCriteria.
     *
     * Map trả về chỉ chứa các trạng thái THỰC CÓ trong dữ liệu; tầng service tự điền 0 cho phần còn lại.
     */
    Map<StudyStatus, Long> countByStatus(FilterCriteria criteria);

    /**
     * Các điều kiện lọc dùng chung của worklist — một bộ duy nhất cho cả search() và countByStatus(),
     * nên hai truy vấn không thể lọc lệch nhau. SearchCriteria chỉ thêm trạng thái, phân trang, sắp xếp.
     *
     * Mọi danh sách null hoặc rỗng nghĩa là không lọc theo điều kiện đó. Danh sách máy và khoa đã được
     * tầng service kiểm tra và chuẩn hóa, trong đó danh sách khoa đã được mở rộng cả nhánh con — DAO
     * không tự suy cây khoa.
     *
     * timeField chọn cột đem so với dateFrom/dateTo: giờ hẹn chụp hoặc giờ kết thúc chụp trên ca chụp,
     * hoặc giờ chỉ định trên phiếu chỉ định.
     *
     * Lọc theo khoa khớp khoa chỉ định của phiếu HOẶC khoa của máy thực hiện, nếu ca có máy.
     *
     * orderingDepartmentIds, rooms, beds là điều kiện "vị trí" của cây khoa lâm sàng: gộp bằng OR thành
     * một điều kiện — khớp khi khoa chỉ định của phiếu, buồng hoặc giường ghi trên phiếu nằm trong danh
     * sách tương ứng, hoặc bệnh nhân đang nằm giường/buồng/khoa đó. Cả ba null hoặc rỗng thì không lọc vị trí.
     */
    record FilterCriteria(Set<Long> departmentIds, List<Long> deviceIds, List<Modality> modalities,
                          PatientClass patientClass, String patientCode, String fullName, String visitCode,
                          String orderCode, WorklistTimeField timeField, LocalDateTime dateFrom,
                          LocalDateTime dateTo, List<Long> orderingDepartmentIds, List<String> rooms,
                          List<String> beds, List<Long> serviceItemIds, List<String> bodyParts) {

        /** Điều kiện không lọc theo vị trí và dịch vụ chụp. */
        public FilterCriteria(Set<Long> departmentIds, List<Long> deviceIds, List<Modality> modalities,
                              PatientClass patientClass, String patientCode, String fullName, String visitCode,
                              String orderCode, WorklistTimeField timeField, LocalDateTime dateFrom,
                              LocalDateTime dateTo) {
            this(departmentIds, deviceIds, modalities, patientClass, patientCode, fullName, visitCode, orderCode,
                    timeField, dateFrom, dateTo, null, null, null, null, null);
        }
    }

    /**
     * Điều kiện tìm ca chụp cho worklist.
     *
     * statuses: null nghĩa là không lọc theo trạng thái; danh sách RỖNG nghĩa là không khớp dòng nào —
     * tầng service trả rỗng khi tab và trạng thái người dùng chọn không có giá trị nào chung, trước đây
     * rỗng bị hiểu nhầm thành "không lọc" và trả về cả worklist.
     *
     * sortField là tên field CỦA ENTITY, ví dụ "scheduledAt"; tầng service đã đổi tên trước khi gọi
     * xuống đây, DAO không tự đoán tên cột.
     */
    record SearchCriteria(FilterCriteria filter, List<StudyStatus> statuses, int page, int pageSize,
                          String sortField, boolean ascending) {
    }

    /** Vị trí của một ca chụp, lấy từ phiếu chỉ định — dùng để đếm số ca ở từng nút cây khoa lâm sàng. */
    record StudyLocationRow(Long patientId, Long orderingDepartmentId, String room, String bed) {
    }

    record SearchResult(List<Study> items, long total) {
    }


    /**
     * Vị trí (bệnh nhân, khoa chỉ định, buồng, giường ghi trên phiếu) của MỌI ca khớp điều kiện, một dòng
     * một ca, không phân trang và bỏ qua sắp xếp. statuses theo cùng quy ước với search().
     */
    List<StudyLocationRow> findLocations(SearchCriteria criteria);
}
