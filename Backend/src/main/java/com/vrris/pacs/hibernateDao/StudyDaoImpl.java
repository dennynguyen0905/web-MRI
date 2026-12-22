package com.vrris.pacs.hibernateDao;

import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.enums.WorklistTimeField;
import com.vrris.pacs.model.Device;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.model.Study;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Path;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

@Repository
public class StudyDaoImpl extends AbstractHibernateDao<Study, Long> implements StudyDao {

    public StudyDaoImpl(EntityManager entityManager) {
        super(entityManager, Study.class);
    }

    @Override
    public Optional<Study> findByAccessionNumber(String accessionNumber) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Study> query = cb.createQuery(Study.class);
        Root<Study> root = query.from(Study.class);
        query.select(root).where(cb.equal(root.get("accessionNumber"), accessionNumber));
        return entityManager.createQuery(query).getResultStream().findFirst();
    }

    @Override
    public List<Study> findByOrderId(Long orderId) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Study> query = cb.createQuery(Study.class);
        Root<Study> root = query.from(Study.class);
        query.select(root)
                .where(cb.equal(root.get("orderId"), orderId))
                .orderBy(cb.asc(root.get("scheduledAt")));
        return entityManager.createQuery(query).getResultList();
    }

    @Override
    public List<Study> findByOrderIds(Collection<Long> orderIds) {
        if (orderIds == null || orderIds.isEmpty()) {
            return List.of();
        }
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Study> query = cb.createQuery(Study.class);
        Root<Study> root = query.from(Study.class);
        query.select(root)
                .where(root.get("orderId").in(orderIds))
                .orderBy(cb.asc(root.get("id")));
        return entityManager.createQuery(query).getResultList();
    }

    @Override
    public long countByAccessionNumberStartingWith(String prefix) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Long> query = cb.createQuery(Long.class);
        Root<Study> root = query.from(Study.class);
        query.select(cb.count(root)).where(cb.like(root.get("accessionNumber"), prefix + "%"));
        return entityManager.createQuery(query).getSingleResult();
    }

    /**
     * Tìm ca chụp cho worklist.
     *
     * Study không khai báo quan hệ @ManyToOne tới chỉ định, bệnh nhân hay dịch vụ, nên ở đây join bằng
     * nhiều Root cộng điều kiện bằng. Cách này cho kết quả đúng như INNER JOIN vì các khóa liên quan đều
     * NOT NULL, mỗi ca luôn khớp đúng một dòng ở mỗi bảng, không làm phình cũng không mất kết quả.
     */
    @Override
    public SearchResult search(SearchCriteria criteria) {
        CriteriaBuilder cb = criteriaBuilder();

        CriteriaQuery<Study> query = cb.createQuery(Study.class);
        Root<Study> studyRoot = query.from(Study.class);
        Root<ImagingOrder> orderRoot = query.from(ImagingOrder.class);
        Root<Patient> patientRoot = query.from(Patient.class);
        Root<ServiceItem> serviceItemRoot = query.from(ServiceItem.class);
        query.select(studyRoot)
                .where(predicates(cb, query, studyRoot, orderRoot, patientRoot, serviceItemRoot, criteria))
                .orderBy(order(cb, studyRoot, orderRoot, patientRoot, criteria));
        List<Study> items = entityManager.createQuery(query)
                .setFirstResult((criteria.page() - 1) * criteria.pageSize())
                .setMaxResults(criteria.pageSize())
                .getResultList();

        CriteriaQuery<Long> countQuery = cb.createQuery(Long.class);
        Root<Study> countStudyRoot = countQuery.from(Study.class);
        Root<ImagingOrder> countOrderRoot = countQuery.from(ImagingOrder.class);
        Root<Patient> countPatientRoot = countQuery.from(Patient.class);
        Root<ServiceItem> countServiceItemRoot = countQuery.from(ServiceItem.class);
        countQuery.select(cb.countDistinct(countStudyRoot))
                .where(predicates(cb, countQuery, countStudyRoot, countOrderRoot, countPatientRoot, countServiceItemRoot, criteria));
        long total = entityManager.createQuery(countQuery).getSingleResult();

        return new SearchResult(items, total);
    }

    /** Nhóm theo trạng thái, dùng cùng điều kiện lọc với search() trừ trạng thái, phân trang, sắp xếp. */
    @Override
    public Map<StudyStatus, Long> countByStatus(FilterCriteria criteria) {
        CriteriaBuilder cb = criteriaBuilder();

        CriteriaQuery<Object[]> query = cb.createQuery(Object[].class);
        Root<Study> studyRoot = query.from(Study.class);
        Root<ImagingOrder> orderRoot = query.from(ImagingOrder.class);
        Root<Patient> patientRoot = query.from(Patient.class);
        Root<ServiceItem> serviceItemRoot = query.from(ServiceItem.class);
        List<Predicate> predicates = commonPredicates(cb, query, studyRoot, orderRoot, patientRoot,
                serviceItemRoot, criteria);
        query.multiselect(studyRoot.get("status"), cb.count(studyRoot))
                .where(predicates.toArray(new Predicate[0]))
                .groupBy(studyRoot.get("status"));

        Map<StudyStatus, Long> result = new EnumMap<>(StudyStatus.class);
        for (Object[] row : entityManager.createQuery(query).getResultList()) {
            result.put((StudyStatus) row[0], (Long) row[1]);
        }
        return result;
    }

    /** Điều kiện lọc của search(): phần dùng chung cộng phần theo trạng thái. */
    private Predicate[] predicates(CriteriaBuilder cb, CriteriaQuery<?> query, Root<Study> studyRoot,
                                    Root<ImagingOrder> orderRoot, Root<Patient> patientRoot,
                                    Root<ServiceItem> serviceItemRoot, SearchCriteria criteria) {
        List<Predicate> predicates = commonPredicates(cb, query, studyRoot, orderRoot, patientRoot, serviceItemRoot,
                criteria.filter());
        if (criteria.statuses() != null) {
            // null nghĩa là không lọc; rỗng nghĩa là không khớp dòng nào.
            predicates.add(criteria.statuses().isEmpty()
                    ? cb.disjunction()
                    : studyRoot.get("status").in(criteria.statuses()));
        }
        return predicates.toArray(new Predicate[0]);
    }

    /**
     * Điều kiện lọc dùng chung cho search() và countByStatus().
     *
     * Một nhánh code duy nhất, nên thêm bộ lọc mới thì hai truy vấn không thể lệch nhau.
     */
    private List<Predicate> commonPredicates(CriteriaBuilder cb, CriteriaQuery<?> query, Root<Study> studyRoot,
                                               Root<ImagingOrder> orderRoot, Root<Patient> patientRoot,
                                               Root<ServiceItem> serviceItemRoot, FilterCriteria filter) {
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.equal(studyRoot.get("orderId"), orderRoot.get("id")));
        predicates.add(cb.equal(orderRoot.get("patientId"), patientRoot.get("id")));
        predicates.add(cb.equal(studyRoot.get("serviceItemId"), serviceItemRoot.get("id")));

        if (filter.deviceIds() != null && !filter.deviceIds().isEmpty()) {
            predicates.add(studyRoot.get("deviceId").in(filter.deviceIds()));
        }
        if (filter.modality() != null) {
            predicates.add(cb.equal(serviceItemRoot.get("modality"), filter.modality()));
        }
        if (filter.patientClass() != null) {
            predicates.add(cb.equal(orderRoot.get("patientClass"), filter.patientClass()));
        }
        addContains(predicates, cb, patientRoot.get("patientCode"), filter.patientCode());
        addContains(predicates, cb, patientRoot.get("fullName"), filter.fullName());
        addContains(predicates, cb, orderRoot.get("visitCode"), filter.visitCode());
        addContains(predicates, cb, orderRoot.get("orderCode"), filter.orderCode());
        if (filter.departmentIds() != null && !filter.departmentIds().isEmpty()) {
            predicates.add(departmentPredicate(cb, query, studyRoot, orderRoot, filter.departmentIds()));
        }
        Predicate location = locationPredicate(cb, orderRoot, filter);
        if (location != null) {
            predicates.add(location);
        }
        if (filter.dateFrom() != null || filter.dateTo() != null) {
            Path<LocalDateTime> timePath = timeFieldPath(studyRoot, orderRoot, filter.timeField());
            if (filter.dateFrom() != null) {
                predicates.add(cb.greaterThanOrEqualTo(timePath, filter.dateFrom()));
            }
            if (filter.dateTo() != null) {
                predicates.add(cb.lessThanOrEqualTo(timePath, filter.dateTo()));
            }
        }
        return predicates;
    }

    /** Thêm điều kiện "chứa chuỗi" khi value có giá trị; bỏ qua khi null hoặc rỗng. */
    private void addContains(List<Predicate> predicates, CriteriaBuilder cb,
                             Expression<String> path, String value) {
        if (value != null && !value.isBlank()) {
            predicates.add(containsIgnoreCase(cb, path, value));
        }
    }

    private Path<LocalDateTime> timeFieldPath(Root<Study> studyRoot, Root<ImagingOrder> orderRoot,
                                              WorklistTimeField timeField) {
        return switch (timeField == null ? WorklistTimeField.SCHEDULED : timeField) {
            case SCHEDULED -> studyRoot.get("scheduledAt");
            case ORDERED -> orderRoot.get("orderedAt");
            case COMPLETED -> studyRoot.get("completedAt");
        };
    }

    /**
     * Khớp khoa theo nhánh khoa chỉ định của phiếu HOẶC nhánh khoa của máy thực hiện.
     *
     * Máy có thể chưa gán nên dùng subquery EXISTS, để không làm mất những ca chưa có máy khi lọc theo
     * nhánh khoa chỉ định.
     */
    private Predicate departmentPredicate(CriteriaBuilder cb, CriteriaQuery<?> query, Root<Study> studyRoot,
                                           Root<ImagingOrder> orderRoot, Set<Long> departmentIds) {
        Subquery<Long> deviceDept = query.subquery(Long.class);
        Root<Device> deviceRoot = deviceDept.from(Device.class);
        deviceDept.select(deviceRoot.get("id"))
                .where(cb.equal(deviceRoot.get("id"), studyRoot.get("deviceId")),
                        deviceRoot.get("departmentId").in(departmentIds));
        return cb.or(cb.exists(deviceDept), orderRoot.get("orderingDepartmentId").in(departmentIds));
    }

    /**
     * Điều kiện vị trí của cây khoa lâm sàng: khoa chỉ định HOẶC buồng HOẶC giường ghi trên phiếu nằm trong
     * danh sách đã chọn. Trả null khi không chọn gì.
     */
    private Predicate locationPredicate(CriteriaBuilder cb, Root<ImagingOrder> orderRoot, FilterCriteria filter) {
        List<Predicate> any = new ArrayList<>();
        if (filter.orderingDepartmentIds() != null && !filter.orderingDepartmentIds().isEmpty()) {
            any.add(orderRoot.get("orderingDepartmentId").in(filter.orderingDepartmentIds()));
        }
        if (filter.rooms() != null && !filter.rooms().isEmpty()) {
            any.add(orderRoot.get("room").in(filter.rooms()));
        }
        if (filter.beds() != null && !filter.beds().isEmpty()) {
            any.add(orderRoot.get("bed").in(filter.beds()));
        }
        return any.isEmpty() ? null : cb.or(any.toArray(new Predicate[0]));
    }

    private jakarta.persistence.criteria.Order[] order(CriteriaBuilder cb, Root<Study> studyRoot,
                                                       Root<ImagingOrder> orderRoot, Root<Patient> patientRoot,
                                                       SearchCriteria criteria) {
        Path<?> sortPath = switch (criteria.sortField()) {
            case "accessionNumber" -> studyRoot.get("accessionNumber");
            case "patientCode" -> patientRoot.get("patientCode");
            case "fullName" -> patientRoot.get("fullName");
            case "orderCode" -> orderRoot.get("orderCode");
            case "orderedAt" -> orderRoot.get("orderedAt");
            case "completedAt" -> studyRoot.get("completedAt");
            case "status" -> studyRoot.get("status");
            case "createdAt" -> studyRoot.get("createdAt");
            default -> studyRoot.get("scheduledAt");
        };
        return orderWithIdTieBreaker(cb, sortPath, studyRoot.get("id"), criteria.ascending());
    }
}
