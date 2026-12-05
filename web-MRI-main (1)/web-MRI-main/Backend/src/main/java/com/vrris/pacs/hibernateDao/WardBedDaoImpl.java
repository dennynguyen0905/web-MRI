package com.vrris.pacs.hibernateDao;

import com.vrris.pacs.dao.WardBedDao;
import com.vrris.pacs.model.WardBed;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Root;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

@Repository
public class WardBedDaoImpl extends AbstractHibernateDao<WardBed, Long> implements WardBedDao {

    public WardBedDaoImpl(EntityManager entityManager) {
        super(entityManager, WardBed.class);
    }

    @Override
    public List<WardBed> findActiveByRoomIds(Collection<Long> roomIds) {
        if (roomIds == null || roomIds.isEmpty()) {
            return List.of();
        }
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<WardBed> query = cb.createQuery(WardBed.class);
        Root<WardBed> root = query.from(WardBed.class);
        query.select(root)
                .where(cb.isTrue(root.get("isActive")), root.get("roomId").in(roomIds))
                .orderBy(
                        cb.asc(root.get("roomId")),
                        cb.asc(root.get("sortOrder")),
                        cb.asc(root.get("id"))
                );
        return entityManager.createQuery(query).getResultList();
    }
}
