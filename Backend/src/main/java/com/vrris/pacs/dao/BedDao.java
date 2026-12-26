package com.vrris.pacs.dao;

import com.vrris.pacs.model.Bed;

import java.util.List;
import java.util.Optional;

public interface BedDao extends BaseDao<Bed, Long> {

    /** Giường đang dùng của một buồng, sắp theo số giường; onlyFree chỉ lấy giường còn trống. */
    List<Bed> findActiveByRoomId(Long roomId, boolean onlyFree);

    Optional<Bed> findByCode(String code);

    /**
     * Chỉ lấy id buồng, KHÔNG đưa entity giường vào persistence context — dùng để biết cần khóa buồng nào
     * trước khi đọc giường kèm khóa.
     */
    Optional<Long> findRoomIdByBedId(Long bedId);

    /**
     * Đọc giường KÈM khóa ghi, lấy dữ liệu mới nhất đã commit.
     *
     * Phải gọi SAU KHI đã khóa buồng của giường đó. Entity đã đọc trước đó trong cùng giao dịch cũng được
     * nạp lại (refresh) nên không bị bản cũ.
     */
    Optional<Bed> findByIdForUpdate(Long id);

    /** Mọi giường của buồng, kể cả giường ngừng dùng, kèm khóa ghi — để tính lại cờ buồng hết chỗ. */
    List<Bed> findByRoomIdForUpdate(Long roomId);

    /** Toàn bộ giường toàn viện (gồm cả bảo trì), sắp theo roomId rồi số giường. */
    List<Bed> findAllOrdered();

    /** Toàn bộ giường của một buồng (gồm cả bảo trì), sắp theo số giường. */
    List<Bed> findAllByRoomId(Long roomId);
}
