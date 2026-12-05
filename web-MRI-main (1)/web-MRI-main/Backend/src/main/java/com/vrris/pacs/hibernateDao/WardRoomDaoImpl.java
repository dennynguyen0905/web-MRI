package com.vrris.pacs.hibernateDao;

import com.vrris.pacs.dao.WardRoomDao;
import com.vrris.pacs.model.WardRoom;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.List;

@Repository
public class WardRoomDaoImpl extends AbstractHibernateDao<WardRoom, Long> implements WardRoomDao {

    public WardRoomDaoImpl(EntityManager entityManager) {
        super(entityManager, WardRoom.class);
    }

    @Override
    public List<WardRoom> findActive(Long departmentId) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<WardRoom> query = cb.createQuery(WardRoom.class);
        Root<WardRoom> root = query.from(WardRoom.class);
        List<Predicate> where = new ArrayList<>();
        where.add(cb.isTrue(root.get("isActive")));
        if (departmentId != null) {
            where.add(cb.equal(root.get("departmentId"), departmentId));
        }
        query.select(root)
                .where(where.toArray(Predicate[]::new))
                .orderBy(
                        cb.asc(root.get("departmentId")),
                        cb.asc(root.get("sortOrder")),
                        cb.asc(root.get("id"))
                );
        return entityManager.createQuery(query).getResultList();
    }
}
