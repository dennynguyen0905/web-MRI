package com.vrris.pacs.hibernateDao;

import com.vrris.pacs.dao.RoomDao;
import com.vrris.pacs.model.Room;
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
public class RoomDaoImpl extends AbstractHibernateDao<Room, Long> implements RoomDao {

    public RoomDaoImpl(EntityManager entityManager) {
        super(entityManager, Room.class);
    }

    @Override
    public List<Room> findActive(Long departmentId, boolean onlyWithFreeBeds) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Room> query = cb.createQuery(Room.class);
        Root<Room> root = query.from(Room.class);
        List<Predicate> where = new ArrayList<>();
        where.add(cb.isTrue(root.get("isActive")));
        if (departmentId != null) {
            where.add(cb.equal(root.get("departmentId"), departmentId));
        }
        if (onlyWithFreeBeds) {
            where.add(cb.isFalse(root.get("isFull")));
        }
        // Mã buồng là chuỗi nên "1103" đứng trước "201" nếu sắp theo mã; vì vậy sắp theo tầng rồi tới mã.
        query.select(root)
                .where(where.toArray(new Predicate[0]))
                .orderBy(cb.asc(root.get("floorNo")), cb.asc(root.get("code")));
        return entityManager.createQuery(query).getResultList();
    }

    @Override
    public Optional<Room> findByCode(String code) {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Room> query = cb.createQuery(Room.class);
        Root<Room> root = query.from(Room.class);
        query.select(root).where(cb.equal(root.get("code"), code));
        return entityManager.createQuery(query).getResultStream().findFirst();
    }

    @Override
    public Optional<Room> findByIdForUpdate(Long id) {
        Room room = entityManager.find(Room.class, id);
        if (room == null) {
            return Optional.empty();
        }
        // Dùng refresh kèm khóa ghi để luôn đọc lại dữ liệu mới nhất đã commit.
        entityManager.refresh(room, LockModeType.PESSIMISTIC_WRITE);
        return Optional.of(room);
    }

    @Override
    public List<Room> findAllOrdered() {
        CriteriaBuilder cb = criteriaBuilder();
        CriteriaQuery<Room> query = cb.createQuery(Room.class);
        Root<Room> root = query.from(Room.class);
        query.select(root).orderBy(cb.asc(root.get("floorNo")), cb.asc(root.get("code")));
        return entityManager.createQuery(query).getResultList();
    }
}
