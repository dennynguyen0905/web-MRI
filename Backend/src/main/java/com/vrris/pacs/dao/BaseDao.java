package com.vrris.pacs.dao;

import java.util.List;
import java.util.Optional;

/**
 * CRUD cơ bản dùng chung cho mọi DAO tự viết.
 *
 * Chỉ có một bản cài duy nhất là AbstractHibernateDao, dùng EntityManager và Criteria API.
 */
public interface BaseDao<T, ID> {

    Optional<T> findById(ID id);

    List<T> findAll();

    T save(T entity);

    void deleteById(ID id);
}
