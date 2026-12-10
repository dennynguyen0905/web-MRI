package com.vrris.pacs.service;

import com.vrris.pacs.dto.request.AdminPasswordResetRequest;
import com.vrris.pacs.dto.request.AdminUserCreateRequest;
import com.vrris.pacs.dto.request.AdminUserUpdateRequest;
import com.vrris.pacs.dto.response.AdminUserResponse;

import java.util.List;

/** Quản trị tài khoản nhân sự và phân quyền RBAC (chỉ dành cho ADMIN). */
public interface AdminUserService {

    List<AdminUserResponse> listUsers(String q, String role, Long departmentId, Boolean isActive);

    AdminUserResponse createUser(AdminUserCreateRequest request);

    AdminUserResponse updateUser(Long id, AdminUserUpdateRequest request);

    void resetPassword(Long id, AdminPasswordResetRequest request);
}
