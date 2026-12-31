package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.ImagingOrder;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** Quy tắc D34: CLINICIAN chỉ đụng được dữ liệu lâm sàng của chỉ định do chính mình chỉ định. */
class ClinicianScopeSupportTest {

    private static final String DOCTOR = "BS Gia Lap A";
    private static final long CALLER_ID = 7L;
    private static final long OTHER_ID = 8L;

    private final AppUserDao appUserDao = mock(AppUserDao.class);

    @AfterEach
    void clearContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void clinician_chi_thay_chi_dinh_cua_tai_khoan_minh_va_chi_tra_mot_lan() {
        loginAsDoctor();

        var visible = ClinicianScopeSupport.clinicalVisibility(appUserDao);

        assertThat(visible.test(order(CALLER_ID))).isTrue();
        // Mọi chỉ định ở đây đều mang tên DOCTOR: trùng tên mà khác tài khoản thì không được xem.
        assertThat(visible.test(order(OTHER_ID))).isFalse();
        assertThat(visible.test(order(null))).isFalse();
        verify(appUserDao, times(1)).findByUsername("nguoi_goi");
    }

    /** Thiếu tài khoản ở cả hai bên không được coi là "cùng một người". */
    @Test
    void clinician_khong_co_tai_khoan_thi_khong_thay_gi() {
        login("CLINICIAN");
        when(appUserDao.findByUsername("nguoi_goi")).thenReturn(Optional.empty());

        assertThat(ClinicianScopeSupport.clinicalVisibility(appUserDao).test(order(null))).isFalse();
    }

    @Test
    void clinician_dung_vao_chi_dinh_nguoi_khac_tra_403() {
        loginAsDoctor();

        assertThatCode(() -> ClinicianScopeSupport.enforceClinicianScope(order(CALLER_ID), appUserDao))
                .doesNotThrowAnyException();
        assertThatExceptionOfType(ApiException.class)
                .isThrownBy(() -> ClinicianScopeSupport.enforceClinicianScope(order(OTHER_ID), appUserDao))
                .satisfies(ex -> assertThat(ex.getStatus()).isEqualTo(HttpStatus.FORBIDDEN));
    }

    @Test
    void vai_tro_khac_khong_bi_gioi_han() {
        login("RADIOLOGIST");

        assertThatCode(() -> ClinicianScopeSupport.enforceClinicianScope(order(OTHER_ID), appUserDao))
                .doesNotThrowAnyException();
        verifyNoInteractions(appUserDao);
    }

    @Test
    void bac_si_nhap_ten_minh_thi_gan_tai_khoan_minh_ke_ca_khi_co_nguoi_trung_ten() {
        loginAsDoctor();
        when(appUserDao.findActiveCliniciansByFullName(DOCTOR))
                .thenReturn(List.of(user(CALLER_ID), user(OTHER_ID)));

        assertThat(ClinicianScopeSupport.resolveOrderingDoctorId(DOCTOR, appUserDao)).isEqualTo(CALLER_ID);
    }

    @Test
    void nhap_ho_chi_gan_khi_dung_mot_bac_si_mang_ten_do() {
        login("TECHNICIAN");
        when(appUserDao.findActiveCliniciansByFullName(DOCTOR))
                .thenReturn(List.of(user(OTHER_ID)), List.of(), List.of(user(CALLER_ID), user(OTHER_ID)));

        assertThat(ClinicianScopeSupport.resolveOrderingDoctorId(DOCTOR, appUserDao)).isEqualTo(OTHER_ID);
        assertThat(ClinicianScopeSupport.resolveOrderingDoctorId(DOCTOR, appUserDao)).isNull();
        assertThat(ClinicianScopeSupport.resolveOrderingDoctorId(DOCTOR, appUserDao)).isNull();
        assertThat(ClinicianScopeSupport.resolveOrderingDoctorId(" ", appUserDao)).isNull();
        assertThat(ClinicianScopeSupport.resolveOrderingDoctorId(null, appUserDao)).isNull();
    }

    private void loginAsDoctor() {
        login("CLINICIAN");
        when(appUserDao.findByUsername("nguoi_goi")).thenReturn(Optional.of(user(CALLER_ID)));
    }

    private static void login(String role) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                "nguoi_goi", null, List.of(new SimpleGrantedAuthority("ROLE_" + role))));
    }

    private static AppUser user(Long id) {
        AppUser user = new AppUser();
        user.setId(id);
        user.setFullName(DOCTOR);
        return user;
    }

    private static ImagingOrder order(Long doctorUserId) {
        ImagingOrder order = new ImagingOrder();
        order.setId(1L);
        order.setOrderingDoctorName(DOCTOR);
        order.setOrderingDoctorUserId(doctorUserId);
        return order;
    }
}
