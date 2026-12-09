package com.vrris.pacs.dao;

import com.vrris.pacs.model.BedAssignment;

import java.util.List;
import java.util.Optional;

public interface BedAssignmentDao extends BaseDao<BedAssignment, Long> {

    /** Đợt nằm đang mở của một giường, đọc kèm khóa ghi. Tối đa một dòng. */
    Optional<BedAssignment> findOpenByBedIdForUpdate(Long bedId);

    /** Đợt nằm đang mở của một bệnh nhân, đọc kèm khóa ghi. Tối đa một dòng. */
    Optional<BedAssignment> findOpenByPatientIdForUpdate(Long patientId);

    /** Giường bệnh nhân đang nằm; truy vấn không khóa, không đưa entity vào persistence context. */
    Optional<Long> findOpenBedIdByPatientId(Long patientId);

    /** Toàn bộ đợt nằm đang mở (releasedAt IS NULL) để ghép vào sơ đồ buồng/giường cho màn quản trị. */
    List<BedAssignment> findAllOpen();

    /**
     * Ghi xuống CSDL ngay.
     *
     * Chuyển giường phải đóng đợt cũ TRƯỚC khi thêm đợt mới; Hibernate mặc định thực thi INSERT trước
     * UPDATE nên sẽ vi phạm ràng buộc "mỗi bệnh nhân chỉ có một đợt đang mở" nếu không flush ở giữa.
     */
    void flush();
}
