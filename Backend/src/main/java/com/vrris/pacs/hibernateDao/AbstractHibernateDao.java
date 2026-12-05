package com.vrris.pacs.hibernateDao;

import com.vrris.pacs.dao.BaseDao;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Order;
import jakarta.persistence.criteria.Path;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;

import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * CRUD cơ bản bằng EntityManager và JPA Criteria API.
 *
 * Dự án chọn tự viết DAO, không dùng interface của Spring Data JPA. Truy vấn động như bộ lọc worklist
 * hay cây khoa được viết thêm ở từng lớp XxxDaoImpl.
 */
public abstract class AbstractHibernateDao<T, ID> implements BaseDao<T, ID> {

    /** Ký tự escape dùng chung cho mọi mệnh đề LIKE tìm kiếm tự do. */
    protected static final char LIKE_ESCAPE = '\\';

    protected final EntityManager entityManager;
    private final Class<T> entityClass;

    protected AbstractHibernateDao(EntityManager entityManager, Class<T> entityClass) {
        this.entityManager = entityManager;
        this.entityClass = entityClass;
    }

    @Override
    public Optional<T> findById(ID id) {
        return Optional.ofNullable(entityManager.find(entityClass, id));
    }

    @Override
    public List<T> findAll() {
        CriteriaBuilder cb = entityManager.getCriteriaBuilder();
        CriteriaQuery<T> query = cb.createQuery(entityClass);
        Root<T> root = query.from(entityClass);
        query.select(root);
        return entityManager.createQuery(query).getResultList();
    }

    /**
     * Lưu entity: id bằng null thì là bản mới nên persist, id khác null thì đã có trong CSDL nên merge.
     *
     * Trước đây dựa vào entityManager.contains(), khiến entity detached bị persist nhầm và ném lỗi.
     * Trả về bản managed — nơi gọi phải dùng GIÁ TRỊ TRẢ VỀ, không dùng tham số truyền vào.
     */
    @Override
    public T save(T entity) {
        Object id = entityManager.getEntityManagerFactory().getPersistenceUnitUtil().getIdentifier(entity);
        if (id == null) {
            entityManager.persist(entity);
            return entity;
        }
        return entityManager.merge(entity);
    }

    @Override
    public void deleteById(ID id) {
        findById(id).ifPresent(entityManager::remove);
    }

    protected CriteriaBuilder criteriaBuilder() {
        return entityManager.getCriteriaBuilder();
    }

    protected Class<T> entityClass() {
        return entityClass;
    }

    /**
     * Dựng chuỗi "%value%" đã escape các ký tự % _ và dấu chéo ngược mà người dùng nhập.
     *
     * Người dùng nhập "_" hay "%" thì phải tìm đúng ký tự đó, không biến thành wildcard khớp mọi dòng.
     */
    protected static String containsPattern(String value) {
        StringBuilder sb = new StringBuilder(value.length() + 2).append('%');
        for (char c : value.toCharArray()) {
            if (c == '%' || c == '_' || c == LIKE_ESCAPE) {
                sb.append(LIKE_ESCAPE);
            }
            sb.append(c);
        }
        return sb.append('%').toString();
    }

    /** Điều kiện "chứa chuỗi", đã escape, không phân biệt hoa thường. */
    protected Predicate containsIgnoreCase(CriteriaBuilder cb, Expression<String> path, String value) {
        return cb.like(cb.lower(path), containsPattern(value.toLowerCase(Locale.ROOT)), LIKE_ESCAPE);
    }

    /**
     * Sắp xếp theo trường người dùng chọn rồi theo id cùng chiều.
     *
     * Cột phụ theo id làm cho phân trang ổn định: không lặp hay mất dòng giữa các trang khi nhiều dòng
     * trùng giá trị sắp xếp.
     */
    protected Order[] orderWithIdTieBreaker(CriteriaBuilder cb, Path<?> sortPath, Path<?> idPath, boolean ascending) {
        return ascending
                ? new Order[]{cb.asc(sortPath), cb.asc(idPath)}
                : new Order[]{cb.desc(sortPath), cb.desc(idPath)};
    }
}
