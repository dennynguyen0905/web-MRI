package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.enums.UserRole;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.ImagingOrder;
import org.springframework.http.HttpStatus;

import java.util.List;
import java.util.Optional;
import java.util.function.Predicate;

import static com.vrris.pacs.service.impl.ServiceSupport.currentAuth;
import static com.vrris.pacs.service.impl.ServiceSupport.currentUser;
import static com.vrris.pacs.service.impl.ServiceSupport.hasAuthority;

/**
 * Quy tắc D34 (`doc/06-rbac-matrix.md` mục 5), nơi duy nhất: CLINICIAN chỉ đụng được dữ liệu lâm sàng của chỉ định
 * do chính mình chỉ định, so id tài khoản với ordering_doctor_user_id. Không so họ tên: hai bác sĩ trùng tên sẽ
 * xem được ca của nhau. Chỉ định chưa gắn tài khoản thì không CLINICIAN nào xem được.
 *
 * Các vai trò khác không bị giới hạn ở đây; quyền theo vai trò do @PreAuthorize ở controller quyết định.
 */
final class ClinicianScopeSupport {

    private ClinicianScopeSupport() {
    }

    /** Điều kiện "người gọi được xem dữ liệu lâm sàng của chỉ định này"; chỉ tra người gọi một lần. */
    static Predicate<ImagingOrder> clinicalVisibility(AppUserDao appUserDao) {
        if (!hasAuthority(currentAuth(), UserRole.CLINICIAN.authority())) {
            return order -> true;
        }
        Long userId = currentUser(appUserDao).map(AppUser::getId).orElse(null);
        return order -> userId != null && userId.equals(order.getOrderingDoctorUserId());
    }

    /** Chỉ định ngoài phạm vi của CLINICIAN đang gọi thì trả 403. */
    static void enforceClinicianScope(ImagingOrder order, AppUserDao appUserDao) {
        if (!clinicalVisibility(appUserDao).test(order)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Chi dinh id=" + order.getId() + " khong thuoc pham vi cua CLINICIAN dang dang nhap.");
        }
    }

    /**
     * CLINICIAN chỉ được đổi bác sĩ chỉ định trên chỉ định của chính mình, ngoài ra trả 403.
     *
     * Không chặn thì bác sĩ ghi tên mình lên chỉ định của người khác là xem được dữ liệu lâm sàng. Chỉ định chưa gắn
     * tài khoản cũng bị chặn; kỹ thuật viên đổi hộ.
     */
    static void enforceCanChangeDoctor(ImagingOrder order, AppUserDao appUserDao) {
        if (!clinicalVisibility(appUserDao).test(order)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Chi bac si dang dung ten chi dinh hoac ky thuat vien duoc doi bac si chi dinh.");
        }
    }

    /**
     * Tài khoản ứng với họ tên bác sĩ chỉ định vừa nhập; null nếu không xác định được chắc chắn.
     *
     * Bác sĩ nhập đúng tên mình thì là chính tài khoản đang đăng nhập, kể cả khi có người trùng tên. Người khác
     * nhập hộ thì chỉ nhận khi đúng một bác sĩ đang hoạt động mang tên đó, trùng tên thì không đoán.
     */
    static Long resolveOrderingDoctorId(String doctorName, AppUserDao appUserDao) {
        if (doctorName == null || doctorName.isBlank()) {
            return null;
        }
        if (hasAuthority(currentAuth(), UserRole.CLINICIAN.authority())) {
            Optional<AppUser> caller = currentUser(appUserDao).filter(u -> doctorName.equals(u.getFullName()));
            if (caller.isPresent()) {
                return caller.get().getId();
            }
        }
        List<AppUser> sameName = appUserDao.findActiveCliniciansByFullName(doctorName);
        return sameName.size() == 1 ? sameName.get(0).getId() : null;
    }
}
