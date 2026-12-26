package com.vrris.pacs.dao;

import com.vrris.pacs.model.Department;

import java.util.List;
import java.util.Optional;

public interface DepartmentDao extends BaseDao<Department, Long> {

    /**
     * Cây khoa rồi tới nhóm: khoa gốc trước, sau đó theo khoa cha, thứ tự sắp xếp rồi id.
     *
     * MySQL đưa giá trị NULL lên trước khi sắp tăng dần, nên khoa gốc luôn đứng trước nhóm con của nó.
     */
    List<Department> findActiveOrderedByTree();

    /** Khoa ĐANG DÙNG theo mã, không phân biệt hoa thường; trả rỗng khi không có. */
    Optional<Department> findActiveByCode(String code);

    /** Toàn bộ khoa và nhóm (kể cả đã ngừng dùng), sắp theo cấu trúc cây cho màn quản trị. */
    List<Department> findAllOrderedByTree();

    /** Tìm khoa/nhóm theo mã (không phân biệt hoa thường, kể cả đã ngừng dùng) để chặn trùng mã. */
    Optional<Department> findByCode(String code);
}
