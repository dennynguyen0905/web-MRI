package com.vrris.pacs.hibernateDao;

import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.model.Department;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Root;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/**
 * Truy vấn danh mục khoa.
 *
 * Thứ tự trả về: khoa gốc trước, sau đó theo khoa cha, thứ tự sắp xếp rồi id. MySQL đưa giá trị NULL lên trước
 * khi sắp tăng dần, nên khoa gốc luôn đứng trước nhóm con của nó.
 */
@Repository
public class DepartmentDaoImpl extends AbstractHibernateDao<Department, Long> implements DepartmentDao {

    public DepartmentDaoImpl(EntityManager entityManager) {
        super(entityManager, Department.class);
    }

    @Override
    public List<Department> findActiveOrderedByTree() {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Department> query = cb.createQuery(Department.class);
        Root<Department> root = query.from(Department.class);
        query.select(root)
                .where(cb.isTrue(root.get("isActive")))
                .orderBy(
                        cb.asc(root.get("parentId")),
                        cb.asc(root.get("sortOrder")),
                        cb.asc(root.get("id"))
                );
        return entityManager.createQuery(query).getResultList();
    }

    @Override
    public Optional<Department> findActiveByCode(String code) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Department> query = cb.createQuery(Department.class);
        Root<Department> root = query.from(Department.class);
        // Collation của CSDL vốn đã không phân biệt hoa thường, nhưng so sánh tay để không phụ thuộc CSDL.
        query.select(root).where(
                cb.equal(cb.upper(root.get("code")), code.toUpperCase(java.util.Locale.ROOT)),
                cb.isTrue(root.get("isActive")));
        return entityManager.createQuery(query).getResultStream().findFirst();
    }

    @Override
    public List<Department> findAllOrderedByTree() {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Department> query = cb.createQuery(Department.class);
        Root<Department> root = query.from(Department.class);
        query.select(root)
                .orderBy(
                        cb.asc(root.get("parentId")),
                        cb.asc(root.get("sortOrder")),
                        cb.asc(root.get("id"))
                );
        return entityManager.createQuery(query).getResultList();
    }

    @Override
    public Optional<Department> findByCode(String code) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Department> query = cb.createQuery(Department.class);
        Root<Department> root = query.from(Department.class);
        query.select(root).where(
                cb.equal(cb.upper(root.get("code")), code.toUpperCase(java.util.Locale.ROOT)));
        return entityManager.createQuery(query).getResultStream().findFirst();
    }
}
