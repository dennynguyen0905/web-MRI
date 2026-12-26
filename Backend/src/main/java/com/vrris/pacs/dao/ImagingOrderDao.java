package com.vrris.pacs.dao;

import com.vrris.pacs.model.ImagingOrder;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface ImagingOrderDao extends BaseDao<ImagingOrder, Long> {

    Optional<ImagingOrder> findByOrderCode(String orderCode);

    /** Đếm số chỉ định có order_code bắt đầu bằng tiền tố (service cấp số qua DailySequenceDao). */
    long countByOrderCodeStartingWith(String prefix);

    Optional<ImagingOrder> findByVisitCode(String visitCode);

    /**
     * Mã lần khám đang mở trong ngày của một bệnh nhân, nếu có.
     *
     * Thêm chỉ định mới cho bệnh nhân đã vào viện trong ngày thì phải gom vào CÙNG một lần khám,
     * không sinh mã mới — nếu không, các chỉ định của cùng một lần vào viện bị tách ra nhiều mã
     * LSVV và tra cứu theo lần khám sẽ sót.
     *
     * Lấy chỉ định gần nhất theo {@code orderedAt}; bỏ qua chỉ định chưa có visit_code.
     */
    Optional<String> findLatestVisitCodeOfPatientOn(Long patientId, LocalDate date);

    /**
     * Mọi chỉ định của một bệnh nhân, MỚI NHẤT TRƯỚC theo {@code orderedAt} (hòa thì id giảm dần).
     *
     * Không phân trang: dùng cho dòng thời gian hồ sơ bệnh nhân, nơi cần đủ lịch sử.
     */
    List<ImagingOrder> findByPatientIdNewestFirst(Long patientId);

    SearchResult search(SearchCriteria criteria);

    /**
     * Điều kiện tìm chỉ định; tham số null nghĩa là không lọc theo điều kiện đó.
     *
     * sortField là tên field CỦA ENTITY, ví dụ "orderedAt"; tầng service đã kiểm tra và đổi tên trước
     * khi gọi xuống đây.
     */
    record SearchCriteria(Long patientId, String orderCode, String visitCode,
                           int page, int pageSize, String sortField, boolean ascending) {
    }

    record SearchResult(List<ImagingOrder> items, long total) {
    }
}
