package com.vrris.pacs.dao;

import com.vrris.pacs.model.AppUser;

import java.util.Optional;

public interface AppUserDao extends BaseDao<AppUser, Long> {

    /** Dùng để đổi tên đăng nhập trong JWT sang id, rồi so với người đang giữ ca chụp. */
    Optional<AppUser> findByUsername(String username);
}
