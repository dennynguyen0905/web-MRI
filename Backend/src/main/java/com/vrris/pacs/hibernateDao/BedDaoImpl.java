package com.vrris.pacs.hibernateDao;

import com.vrris.pacs.dao.BedDao;
import com.vrris.pacs.model.Bed;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

@Repository
public class BedDaoImpl extends AbstractHibernateDao<Bed, Long> implements BedDao {

    public BedDaoImpl(EntityManager entityManager) {
        super(entityManager, Bed.class);
    }

    @Override
    public List<Bed> findActiveByRoomId(Long roomId, boolean onlyFree) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Bed> query = cb.createQuery(Bed.class);
        Root<Bed> root = query.from(Bed.class);
        List<Predicate> where = new ArrayList<>();
        where.add(cb.equal(root.get("roomId"), roomId));
        where.add(cb.isTrue(root.get("isActive")));
        if (onlyFree) {
            where.add(cb.isFalse(root.get("isOccupied")));
        }
        query.select(root).where(where.toArray(new Predicate[0])).orderBy(cb.asc(root.get("bedNo")));
        return entityManager.createQuery(query).getResultList();
    }

    @Override
    public Optional<Bed> findByCode(String code) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Bed> query = cb.createQuery(Bed.class);
        Root<Bed> root = query.from(Bed.class);
        query.select(root).where(cb.equal(root.get("code"), code));
        return entityManager.createQuery(query).getResultStream().findFirst();
    }

    @Override
    public Optional<Long> findRoomIdByBedId(Long bedId) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Long> query = cb.createQuery(Long.class);
        Root<Bed> root = query.from(Bed.class);
        query.select(root.get("roomId")).where(cb.equal(root.get("id"), bedId));
        return entityManager.createQuery(query).getResultStream().findFirst();
    }

    @Override
    public Optional<Bed> findByIdForUpdate(Long id) {
        return lockLatest(entityManager.find(Bed.class, id));
    }

    /**
     * find(..., PESSIMISTIC_WRITE) tren entity DA nam trong persistence context chi khoa hang chu khong
     * doc lai du lieu; refresh(..., PESSIMISTIC_WRITE) luon SELECT ... FOR UPDATE va ghi de bang du lieu
     * moi nhat da commit (khong phu thuoc snapshot REPEATABLE READ cua giao dich hien tai).
     */
    private Optional<Bed> lockLatest(Bed bed) {
        if (bed == null) {
            return Optional.empty();
        }
        entityManager.refresh(bed, LockModeType.PESSIMISTIC_WRITE);
        return Optional.of(bed);
    }

    @Override
    public List<Bed> findByRoomIdForUpdate(Long roomId) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Bed> query = cb.createQuery(Bed.class);
        Root<Bed> root = query.from(Bed.class);
        query.select(root).where(cb.equal(root.get("roomId"), roomId)).orderBy(cb.asc(root.get("bedNo")));
        return entityManager.createQuery(query).setLockMode(LockModeType.PESSIMISTIC_WRITE).getResultList();
    }
}
