package com.vrris.pacs.hibernateDao;

import com.vrris.pacs.dao.BedAssignmentDao;
import com.vrris.pacs.model.BedAssignment;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Root;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public class BedAssignmentDaoImpl extends AbstractHibernateDao<BedAssignment, Long> implements BedAssignmentDao {

    public BedAssignmentDaoImpl(EntityManager entityManager) {
        super(entityManager, BedAssignment.class);
    }

    @Override
    public Optional<BedAssignment> findOpenByBedIdForUpdate(Long bedId) {
        return findOpenForUpdate("bedId", bedId);
    }

    @Override
    public Optional<BedAssignment> findOpenByPatientIdForUpdate(Long patientId) {
        return findOpenForUpdate("patientId", patientId);
    }

    @Override
    public Optional<Long> findOpenBedIdByPatientId(Long patientId) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Long> query = cb.createQuery(Long.class);
        Root<BedAssignment> root = query.from(BedAssignment.class);
        query.select(root.get("bedId"))
                .where(cb.equal(root.get("patientId"), patientId), cb.isNull(root.get("releasedAt")));
        return entityManager.createQuery(query).getResultStream().findFirst();
    }

    @Override
    public List<BedAssignment> findAllOpen() {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<BedAssignment> query = cb.createQuery(BedAssignment.class);
        Root<BedAssignment> root = query.from(BedAssignment.class);
        query.select(root).where(cb.isNull(root.get("releasedAt")));
        return entityManager.createQuery(query).getResultList();
    }

    @Override
    public void flush() {
        entityManager.flush();
    }

    private Optional<BedAssignment> findOpenForUpdate(String column, Long value) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<BedAssignment> query = cb.createQuery(BedAssignment.class);
        Root<BedAssignment> root = query.from(BedAssignment.class);
        query.select(root).where(cb.equal(root.get(column), value), cb.isNull(root.get("releasedAt")));
        return entityManager.createQuery(query)
                .setLockMode(LockModeType.PESSIMISTIC_WRITE)
                .getResultStream().findFirst();
    }
}
