package com.vrris.pacs.rule;

import java.util.Collection;
import java.util.HashSet;
import java.util.Set;

/**
 * Mở rộng danh sách khoa được lọc thành "gồm cả nhánh con": chọn một khoa thì lấy luôn các nhóm/phòng
 * trực thuộc.
 *
 * Nhận vào cặp (id, parentId) thuần, không phụ thuộc entity Department — tầng service tự chuyển đổi
 * trước khi gọi.
 */
public final class DepartmentTreeExpander {

    private DepartmentTreeExpander() {
    }

    public record Node(Long id, Long parentId) {
    }

    /** Lặp cho đến khi không thêm được id nào, nên cây sâu hơn hai cấp vẫn đúng. */
    public static Set<Long> expand(Collection<Node> allNodes, Collection<Long> requestedIds) {
        Set<Long> result = new HashSet<>(requestedIds);
        boolean added = true;
        while (added) {
            added = false;
            for (Node node : allNodes) {
                if (node.parentId() != null && result.contains(node.parentId()) && !result.contains(node.id())) {
                    result.add(node.id());
                    added = true;
                }
            }
        }
        return result;
    }
}
