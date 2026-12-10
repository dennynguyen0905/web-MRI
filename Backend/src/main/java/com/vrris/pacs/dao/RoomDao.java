package com.vrris.pacs.dao;

import com.vrris.pacs.model.Room;

import java.util.List;
import java.util.Optional;

public interface RoomDao extends BaseDao<Room, Long> {

    /**
     * Buồng đang dùng, sắp theo tầng rồi mã buồng. Lọc theo khoa khi departmentId khác null; chỉ lấy
     * buồng còn chỗ khi onlyWithFreeBeds bằng true.
     */
    List<Room> findActive(Long departmentId, boolean onlyWithFreeBeds);

    Optional<Room> findByCode(String code);

    /**
     * Đọc buồng KÈM khóa ghi.
     *
     * Mọi thao tác đổi chủ giường trong một buồng phải khóa buồng trước, để hai giao dịch không cùng sửa
     * cờ buồng hết chỗ. Khóa nhiều buồng thì khóa theo id tăng dần để không deadlock.
     */
    Optional<Room> findByIdForUpdate(Long id);

    /** Toàn bộ buồng (gồm cả buồng ngừng dùng), sắp theo tầng rồi mã buồng cho màn quản trị. */
    List<Room> findAllOrdered();
}
