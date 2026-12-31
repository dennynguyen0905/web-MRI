package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.ImagingOrderDao;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.enums.UserRole;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Study;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;

import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Tiện ích nội bộ dùng chung cho ba service của luồng ca chụp: worklist, chuyển trạng thái, tải ảnh. */
final class StudyServiceSupport {

    private StudyServiceSupport() {
    }

    /** Tìm ca chụp theo id; không có thì báo lỗi 404. */
    static Study findStudyOrThrow(StudyDao studyDao, Long id) {
        return studyDao.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "STUDY_NOT_FOUND",
                        "Khong tim thay ca chup id=" + id));
    }

    /** Tìm chỉ định theo id; không có thì báo lỗi 404. */
    static ImagingOrder findOrderOrThrow(ImagingOrderDao imagingOrderDao, Long orderId) {
        return imagingOrderDao.findById(orderId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "IMAGING_ORDER_NOT_FOUND",
                        "Khong tim thay chi dinh id=" + orderId));
    }

    /** Suy id bệnh nhân của một ca chụp qua chỉ định của nó, để ghi vào audit_log. */
    static Long resolvePatientId(ImagingOrderDao imagingOrderDao, Study study) {
        if (study == null || study.getOrderId() == null) {
            return null;
        }
        return imagingOrderDao.findById(study.getOrderId())
                .map(ImagingOrder::getPatientId)
                .orElse(null);
    }

    /** Danh sách id không null, không trùng của một tập đối tượng - đầu vào cho StudyLookupDao. */
    static <T> List<Long> collectIds(Collection<T> items, Function<T, Long> idGetter) {
        return items.stream().map(idGetter).filter(Objects::nonNull).distinct().toList();
    }

    /** Dựng map tra nhanh theo id. */
    static <T> Map<Long, T> byId(Collection<T> items, Function<T, Long> idGetter) {
        return items.stream().collect(Collectors.toMap(idGetter, Function.identity(), (a, b) -> a));
    }

    /**
     * Trạng thái hiện tại của ca chụp.
     *
     * Entity đã map sẵn cột status sang enum, nên ở đây chỉ còn phải chặn trường hợp NULL —
     * dữ liệu lệch, vì cột này là NOT NULL trong CSDL.
     */
    static StudyStatus parseStoredStatus(Study study) {
        StudyStatus status = study.getStatus();
        if (status == null) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "STUDY_STATUS_INVALID",
                    "Ca chup id=" + study.getId() + " khong co trang thai trong CSDL");
        }
        return status;
    }

    /** Tập vai trò của người đang đăng nhập; rỗng nếu chưa đăng nhập. */
    static Set<UserRole> rolesOf(Authentication auth) {
        Set<UserRole> roles = EnumSet.noneOf(UserRole.class);
        if (auth == null) {
            return roles;
        }
        for (GrantedAuthority authority : auth.getAuthorities()) {
            UserRole role = UserRole.fromAuthority(authority.getAuthority());
            if (role != null) {
                roles.add(role);
            }
        }
        return roles;
    }

    /** Người đang đăng nhập có ít nhất một trong các vai trò truyền vào hay không. */
    static boolean hasAnyRole(Authentication auth, UserRole... roles) {
        Set<UserRole> actual = rolesOf(auth);
        for (UserRole role : roles) {
            if (actual.contains(role)) {
                return true;
            }
        }
        return false;
    }
}
