package com.vrris.pacs.hibernateDao;

import com.vrris.pacs.dao.ClinicalSnapshotVersionDao;
import com.vrris.pacs.model.ClinicalSnapshotVersion;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Root;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public class ClinicalSnapshotVersionDaoImpl extends AbstractHibernateDao<ClinicalSnapshotVersion, Long>
        implements ClinicalSnapshotVersionDao {

    public ClinicalSnapshotVersionDaoImpl(EntityManager entityManager) {
        super(entityManager, ClinicalSnapshotVersion.class);
    }

    @Override
    public List<ClinicalSnapshotVersion> findBySnapshotId(Long snapshotId) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<ClinicalSnapshotVersion> query = cb.createQuery(ClinicalSnapshotVersion.class);
        Root<ClinicalSnapshotVersion> root = query.from(ClinicalSnapshotVersion.class);
        query.select(root)
                .where(cb.equal(root.get("snapshotId"), snapshotId))
                .orderBy(cb.desc(root.get("versionNo")));
        return entityManager.createQuery(query).getResultList();
    }

    @Override
    public Optional<ClinicalSnapshotVersion> findBySnapshotIdAndVersionNo(Long snapshotId, int versionNo) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<ClinicalSnapshotVersion> query = cb.createQuery(ClinicalSnapshotVersion.class);
        Root<ClinicalSnapshotVersion> root = query.from(ClinicalSnapshotVersion.class);
        query.select(root).where(
                cb.equal(root.get("snapshotId"), snapshotId),
                cb.equal(root.get("versionNo"), versionNo));
        return entityManager.createQuery(query).getResultStream().findFirst();
    }
}
