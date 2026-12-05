package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dto.response.DepartmentResponse;
import com.vrris.pacs.mapper.DepartmentMapper;
import com.vrris.pacs.service.DepartmentService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Danh mục khoa và nhóm/phòng.
 *
 * Đây là dữ liệu danh mục, không phải dữ liệu bệnh nhân, nên KHÔNG ghi audit_log.
 */
@Service
public class DepartmentServiceImpl implements DepartmentService {

    private final DepartmentDao departmentDao;
    private final DepartmentMapper departmentMapper;

    /** Khởi tạo với DAO và mapper của khoa. */
    public DepartmentServiceImpl(DepartmentDao departmentDao, DepartmentMapper departmentMapper) {
        this.departmentDao = departmentDao;
        this.departmentMapper = departmentMapper;
    }

    /** Khoa đang hoạt động, sắp theo cấu trúc cây: khoa cha trước, rồi theo sortOrder. */
    @Override
    @Transactional(readOnly = true)
    public List<DepartmentResponse> listDepartments() {
        return departmentMapper.toResponseList(departmentDao.findActiveOrderedByTree());
    }
}
