package com.vrris.pacs.service;

import com.vrris.pacs.dto.response.DepartmentResponse;

import java.util.List;

/** Danh mục khoa và nhóm/phòng trực thuộc. */
public interface DepartmentService {

    /** Danh sách khoa đang hoạt động, sắp theo cấu trúc cây (khoa cha trước, rồi theo sortOrder). */
    List<DepartmentResponse> listDepartments();
}
