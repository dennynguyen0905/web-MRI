package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.dto.request.WorklistFilterRequest;
import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.enums.PatientClass;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.enums.WorklistTab;
import com.vrris.pacs.enums.WorklistTimeField;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.rule.DepartmentTreeExpander;

import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

import static com.vrris.pacs.service.impl.ServiceSupport.blankToNull;
import static com.vrris.pacs.service.impl.ServiceSupport.parseEnumOrNull;

/**
 * Chuẩn hóa bộ lọc worklist từ tầng REST sang điều kiện của DAO.
 *
 * <p>Một nhánh code duy nhất cho worklist ({@code GET /studies}), ô đếm theo trạng thái
 * ({@code GET /studies/status-counts}) và cây khoa lâm sàng ({@code GET /wards}), nên ba endpoint không
 * thể hiểu cùng một bộ tham số theo hai cách.
 */
final class WorklistFilterSupport {

    static final WorklistTimeField DEFAULT_TIME_FIELD = WorklistTimeField.SCHEDULED;

    private WorklistFilterSupport() {
    }

    /**
     * Mở rộng cây khoa, parse enum (sai thì 400), đổi ngày thành khoảng thời gian, bỏ chuỗi rỗng.
     *
     * @param includeLocation false để bỏ điều kiện vị trí (khoa chỉ định / buồng / giường) — dùng khi đếm
     *                        số ca ở TỪNG nút của cây khoa, nơi vị trí là chiều nhóm chứ không phải bộ lọc
     */
    static StudyDao.FilterCriteria toFilterCriteria(WorklistFilterRequest filter, DepartmentDao departmentDao,
                                                    boolean includeLocation) {
        return new StudyDao.FilterCriteria(
                expandDepartmentIds(filter.departmentId(), departmentDao),
                filter.deviceId(),
                parseEnums(filter.modality(), Modality.class, "modality"),
                parseEnumOrNull(filter.patientClass(), PatientClass.class, "patient_class"),
                blankToNull(filter.patientCode()),
                blankToNull(filter.fullName()),
                blankToNull(filter.visitCode()),
                blankToNull(filter.orderCode()),
                filter.timeField() == null || filter.timeField().isBlank()
                        ? DEFAULT_TIME_FIELD
                        : parseEnumOrNull(filter.timeField(), WorklistTimeField.class, "time_field"),
                filter.dateFrom() == null ? null : filter.dateFrom().atStartOfDay(),
                filter.dateTo() == null ? null : filter.dateTo().atTime(23, 59, 59),
                includeLocation ? filter.orderingDepartmentId() : null,
                includeLocation ? blankItemsRemoved(filter.room()) : null,
                includeLocation ? blankItemsRemoved(filter.bed()) : null,
                filter.serviceItemId(),
                blankItemsRemoved(filter.bodyPart()));
    }

    /**
     * Giao bộ trạng thái của tab với danh sách trạng thái người dùng chọn (giá trị sai thì 400).
     *
     * <p>Trả null nghĩa là không lọc theo trạng thái; trả danh sách rỗng nghĩa là không trạng thái nào khớp.
     */
    static List<StudyStatus> resolveStatuses(WorklistFilterRequest filter) {
        WorklistTab tab = parseEnumOrNull(filter.tab(), WorklistTab.class, "tab");
        List<StudyStatus> requested = parseEnums(filter.status(), StudyStatus.class, "status");
        Set<StudyStatus> tabStatuses = null;
        if (tab == WorklistTab.PENDING) {
            tabStatuses = EnumSet.of(StudyStatus.SCHEDULED);
        } else if (tab == WorklistTab.DONE) {
            tabStatuses = EnumSet.complementOf(EnumSet.of(StudyStatus.SCHEDULED));
        }

        if (requested.isEmpty()) {
            return tabStatuses == null ? null : List.copyOf(tabStatuses);
        }
        if (tabStatuses == null) {
            return requested;
        }
        List<StudyStatus> intersection = new ArrayList<>(requested);
        intersection.retainAll(tabStatuses);
        return intersection;
    }

    /** Parse danh sách chuỗi thành enum, bỏ phần tử rỗng; giá trị sai thì trả 400. */
    private static <E extends Enum<E>> List<E> parseEnums(List<String> rawValues, Class<E> type, String field) {
        if (rawValues == null || rawValues.isEmpty()) {
            return List.of();
        }
        List<E> parsed = new ArrayList<>();
        for (String raw : rawValues) {
            if (raw != null && !raw.isBlank()) {
                parsed.add(parseEnumOrNull(raw, type, field));
            }
        }
        return parsed;
    }

    /** Bỏ phần tử rỗng hoặc toàn khoảng trắng, cắt khoảng trắng hai đầu; danh sách rỗng thành null. */
    static List<String> blankItemsRemoved(List<String> values) {
        if (values == null) {
            return null;
        }
        List<String> cleaned = values.stream()
                .filter(v -> v != null && !v.isBlank())
                .map(String::trim)
                .toList();
        return cleaned.isEmpty() ? null : cleaned;
    }

    /** Mở rộng danh sách khoa được chọn thành toàn bộ nhánh con, để lọc gồm cả khoa cha và khoa con. */
    private static Set<Long> expandDepartmentIds(List<Long> departmentId, DepartmentDao departmentDao) {
        if (departmentId == null || departmentId.isEmpty()) {
            return Set.of();
        }
        List<DepartmentTreeExpander.Node> nodes = departmentDao.findAll().stream()
                .map((Department d) -> new DepartmentTreeExpander.Node(d.getId(), d.getParentId()))
                .toList();
        return DepartmentTreeExpander.expand(nodes, departmentId);
    }
}
