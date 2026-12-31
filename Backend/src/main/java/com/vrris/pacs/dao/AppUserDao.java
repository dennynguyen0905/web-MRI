package com.vrris.pacs.dao;

import com.vrris.pacs.model.AppUser;

import java.util.List;
import java.util.Optional;

public interface AppUserDao extends BaseDao<AppUser, Long> {

    /** Dùng để đổi tên đăng nhập trong JWT sang id, rồi so với người đang giữ ca chụp. */
    Optional<AppUser> findByUsername(String username);

    /** Toàn bộ tài khoản trong hệ thống (gồm cả tài khoản đang bị khóa), sắp theo id tăng dần. */
    List<AppUser> findAllOrdered();

    /** Bác sĩ lâm sàng đang hoạt động có đúng họ tên này (phân biệt dấu và hoa thường). */
    List<AppUser> findActiveCliniciansByFullName(String fullName);
}
