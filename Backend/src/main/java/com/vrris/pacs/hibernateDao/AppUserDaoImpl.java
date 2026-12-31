package com.vrris.pacs.hibernateDao;

import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.enums.UserRole;
import com.vrris.pacs.model.AppUser;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Root;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public class AppUserDaoImpl extends AbstractHibernateDao<AppUser, Long> implements AppUserDao {

    public AppUserDaoImpl(EntityManager entityManager) {
        super(entityManager, AppUser.class);
    }

    @Override
    public Optional<AppUser> findByUsername(String username) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<AppUser> query = cb.createQuery(AppUser.class);
        Root<AppUser> root = query.from(AppUser.class);
        query.select(root).where(cb.equal(root.get("username"), username));
        return entityManager.createQuery(query).getResultStream().findFirst();
    }

    @Override
    public List<AppUser> findAllOrdered() {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<AppUser> query = cb.createQuery(AppUser.class);
        Root<AppUser> root = query.from(AppUser.class);
        query.select(root).orderBy(cb.asc(root.get("id")));
        return entityManager.createQuery(query).getResultList();
    }

    @Override
    public List<AppUser> findActiveCliniciansByFullName(String fullName) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<AppUser> query = cb.createQuery(AppUser.class);
        Root<AppUser> root = query.from(AppUser.class);
        query.select(root).distinct(true).where(
                cb.equal(root.get("fullName"), fullName),
                cb.isTrue(root.get("isActive")),
                cb.equal(root.join("roles").get("code"), UserRole.CLINICIAN.name()));
        // Collation của MySQL coi "Lê" và "le" là một nên phải so lại chính xác ở đây.
        return entityManager.createQuery(query).getResultStream()
                .filter(user -> fullName.equals(user.getFullName()))
                .toList();
    }
}
