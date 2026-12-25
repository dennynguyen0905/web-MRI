package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dao.ImagingOrderDao;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.enums.UserRole;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.Study;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** Phủ các nhánh biên của tiện ích ServiceSupport và StudyServiceSupport. */
class ServiceSupportBranchTest {

    private static final Map<String, String> SORTABLE = Map.of("created_at", "createdAt");

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void so_trang_va_kich_thuoc_trang_ap_mac_dinh_va_gioi_han() {
        assertThat(ServiceSupport.safePage(null)).isEqualTo(1);
        assertThat(ServiceSupport.safePage(0)).isEqualTo(1);
        assertThat(ServiceSupport.safePage(3)).isEqualTo(3);
        assertThat(ServiceSupport.safePageSize(null)).isEqualTo(ServiceSupport.DEFAULT_PAGE_SIZE);
        assertThat(ServiceSupport.safePageSize(-5)).isEqualTo(ServiceSupport.DEFAULT_PAGE_SIZE);
        assertThat(ServiceSupport.safePageSize(10_000)).isEqualTo(ServiceSupport.MAX_PAGE_SIZE);
        assertThat(ServiceSupport.safePageSize(15)).isEqualTo(15);
    }

    @Test
    void chuan_hoa_chuoi_rong_va_viet_thuong() {
        assertThat(ServiceSupport.normalizeLower(null)).isNull();
        assertThat(ServiceSupport.normalizeLower("   ")).isNull();
        assertThat(ServiceSupport.normalizeLower(" AbC ")).isEqualTo("abc");
        assertThat(ServiceSupport.blankToNull(null)).isNull();
        assertThat(ServiceSupport.blankToNull(" x ")).isEqualTo("x");
    }

    @Test
    void parse_sort_mac_dinh_chieu_va_loi() {
        assertThat(ServiceSupport.parseSort(null, SORTABLE, "id", false))
                .isEqualTo(new ServiceSupport.SortSpec("id", false));
        assertThat(ServiceSupport.parseSort(" ", SORTABLE, "id", true))
                .isEqualTo(new ServiceSupport.SortSpec("id", true));
        assertThat(ServiceSupport.parseSort("created_at", SORTABLE, "id", false))
                .isEqualTo(new ServiceSupport.SortSpec("createdAt", true));
        assertThat(ServiceSupport.parseSort("created_at, DESC", SORTABLE, "id", true))
                .isEqualTo(new ServiceSupport.SortSpec("createdAt", false));
        assertThatThrownBy(() -> ServiceSupport.parseSort("created_at,up", SORTABLE, "id", true))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("chieu sap xep");
        assertThatThrownBy(() -> ServiceSupport.parseSort("bogus,asc", SORTABLE, "id", true))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("bogus");
    }

    @Test
    void parse_enum_rong_tra_null_sai_tra_400() {
        assertThat(ServiceSupport.parseEnumOrNull(null, StudyStatus.class, "status")).isNull();
        assertThat(ServiceSupport.parseEnumOrNull(" ", StudyStatus.class, "status")).isNull();
        assertThat(ServiceSupport.parseEnumOrNull("READ", StudyStatus.class, "status")).isEqualTo(StudyStatus.READ);
        assertThatThrownBy(() -> ServiceSupport.parseEnumOrNull("read", StudyStatus.class, "status"))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException) e).getStatus()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void username_hien_tai_la_system_khi_chua_dang_nhap_hoac_principal_null() {
        assertThat(ServiceSupport.currentUsername()).isEqualTo("system");
        SecurityContextHolder.getContext().setAuthentication(new TestingAuthenticationToken(null, null));
        assertThat(ServiceSupport.currentUsername()).isEqualTo("system");
        SecurityContextHolder.getContext().setAuthentication(new TestingAuthenticationToken("ktv01", null));
        assertThat(ServiceSupport.currentUsername()).isEqualTo("ktv01");
    }

    @Test
    void nguoi_dung_hien_tai_rong_khi_chua_xac_thuc_hoac_an_danh() {
        AppUserDao dao = mock(AppUserDao.class);
        assertThat(ServiceSupport.currentUser(dao)).isEmpty();

        TestingAuthenticationToken unauthenticated = new TestingAuthenticationToken("ktv01", null);
        unauthenticated.setAuthenticated(false);
        SecurityContextHolder.getContext().setAuthentication(unauthenticated);
        assertThat(ServiceSupport.currentUser(dao)).isEmpty();

        SecurityContextHolder.getContext().setAuthentication(new AnonymousAuthenticationToken(
                "key", "anonymousUser", List.of(new SimpleGrantedAuthority("ROLE_ANONYMOUS"))));
        assertThat(ServiceSupport.currentUser(dao)).isEmpty();
        verifyNoInteractions(dao);

        AppUser user = new AppUser();
        user.setUsername("ktv01");
        when(dao.findByUsername("ktv01")).thenReturn(Optional.of(user));
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                "ktv01", null, List.of(new SimpleGrantedAuthority("ROLE_TECHNICIAN"))));
        assertThat(ServiceSupport.currentUser(dao)).containsSame(user);
    }

    @Test
    void kiem_quyen_voi_auth_null_va_co_quyen() {
        assertThat(ServiceSupport.hasAuthority(null, "ROLE_ADMIN")).isFalse();
        assertThat(ServiceSupport.hasAnyAuthority(null, "ROLE_ADMIN")).isFalse();
        UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(
                "u", null, List.of(new SimpleGrantedAuthority("ROLE_APPROVER")));
        assertThat(ServiceSupport.hasAnyAuthority(auth, "ROLE_ADMIN", "ROLE_APPROVER")).isTrue();
        assertThat(ServiceSupport.hasAnyAuthority(auth, "ROLE_ADMIN")).isFalse();
    }

    @Test
    void suy_benh_nhan_cua_ca_tra_null_khi_thieu_ca_hoac_chi_dinh() {
        ImagingOrderDao dao = mock(ImagingOrderDao.class);
        assertThat(StudyServiceSupport.resolvePatientId(dao, null)).isNull();
        assertThat(StudyServiceSupport.resolvePatientId(dao, new Study())).isNull();
        verifyNoInteractions(dao);

        Study s = new Study();
        s.setOrderId(5L);
        when(dao.findById(5L)).thenReturn(Optional.empty());
        assertThat(StudyServiceSupport.resolvePatientId(dao, s)).isNull();
    }

    @Test
    void trang_thai_luu_null_tra_500() {
        Study s = new Study();
        s.setId(42L);
        assertThatThrownBy(() -> StudyServiceSupport.parseStoredStatus(s))
                .isInstanceOf(ApiException.class)
                .satisfies(e -> {
                    assertThat(((ApiException) e).getStatus()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
                    assertThat(((ApiException) e).getCode()).isEqualTo("STUDY_STATUS_INVALID");
                });
    }

    @Test
    void vai_tro_cua_auth_null_rong_va_bo_quyen_la() {
        assertThat(StudyServiceSupport.rolesOf(null)).isEmpty();
        assertThat(StudyServiceSupport.hasAnyRole(null, UserRole.ADMIN)).isFalse();
        UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken("u", null, List.of(
                new SimpleGrantedAuthority("ROLE_TECHNICIAN"), new SimpleGrantedAuthority("SCOPE_read"),
                new SimpleGrantedAuthority("ROLE_UNKNOWN")));
        assertThat(StudyServiceSupport.rolesOf(auth)).containsExactly(UserRole.TECHNICIAN);
        assertThat(StudyServiceSupport.hasAnyRole(auth, UserRole.ADMIN, UserRole.TECHNICIAN)).isTrue();
    }
}
