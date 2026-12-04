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
    public long countByAccessionNumberStartingWith(String prefix) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Long> query = cb.createQuery(Long.class);
        Root<Study> root = query.from(Study.class);
        query.select(cb.count(root)).where(cb.like(root.get("accessionNumber"), prefix + "%"));
        return entityManager.createQuery(query).getSingleResult();
    }

    /**
     * Study khong co @ManyToOne toi ImagingOrder/Patient/ServiceItem (xem Javadoc model.Study) -
     * join bang nhieu Root + dieu kien bang (cross join + predicate = INNER JOIN dung, vi
     * study.order_id/service_item_id va imaging_order.patient_id la NOT NULL nen moi Study luon
     * khop dung 1 dong ImagingOrder/Patient/ServiceItem, khong lam phinh/mat ket qua).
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

    /** IN-09: group by status, cung dieu kien loc voi search() tru statuses/page/sort (xem Javadoc dao.StudyDao). */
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

    /** Dieu kien loc cua search(): phan dung chung + phan theo status. */
    private Predicate[] predicates(CriteriaBuilder cb, CriteriaQuery<?> query, Root<Study> studyRoot,
                                    Root<ImagingOrder> orderRoot, Root<Patient> patientRoot,
                                    Root<ServiceItem> serviceItemRoot, SearchCriteria criteria) {
        List<Predicate> predicates = commonPredicates(cb, query, studyRoot, orderRoot, patientRoot, serviceItemRoot,
                criteria.filter());
        if (criteria.statuses() != null) {
            // null = khong loc; rong = khong khop dong nao (xem Javadoc dao.StudyDao.SearchCriteria).
            predicates.add(criteria.statuses().isEmpty()
                    ? cb.disjunction()
                    : studyRoot.get("status").in(criteria.statuses()));
        }
        return predicates.toArray(new Predicate[0]);
    }

    /**
     * Dieu kien loc dung chung cho search() va countByStatus() - mot nhanh code duy nhat, nen hai
     * truy van khong the lech nhau khi them bo loc moi (IN-07/IN-09).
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

    /** Them dieu kien LIKE '%value%' khi value co gia tri; bo qua khi null/blank. */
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
     * Khop department: dung nhanh ordering_department_id (imaging_order) HOAC nhanh
     * device.department_id (device thuc hien, co the NULL - dung subquery EXISTS de khong lam
     * mat cac Study chua gan may khi loc theo nhanh cua order).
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
