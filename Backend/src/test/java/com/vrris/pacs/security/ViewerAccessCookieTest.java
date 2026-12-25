package com.vrris.pacs.security;

import io.jsonwebtoken.Claims;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.mock.web.MockHttpServletRequest;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ViewerAccessCookieTest {

    private final JwtService jwtService = new JwtService("test-secret-chi-dung-trong-unit-test-32b", 15);
    private final ViewerAccessCookie cookie = new ViewerAccessCookie(jwtService);

    @Test
    void mo_nhieu_ca_thi_chi_giu_cac_ca_gan_nhat_va_cookie_van_duoi_4KB() {
        String session = jwtService.generateToken("bscdha", List.of("RADIOLOGIST"));
        String value = null;
        // UID DICOM dài nhất là 64 ký tự.
        for (int i = 0; i < ViewerAccessCookie.MAX_STUDIES + 5; i++) {
            value = cookie.grant(request(session, value), uid(i)).getValue();
        }

        List<String> studies = ViewerAccessCookie.studiesOf(read(value));
        assertThat(studies).hasSize(ViewerAccessCookie.MAX_STUDIES)
                .doesNotContain(uid(4)).contains(uid(5), uid(ViewerAccessCookie.MAX_STUDIES + 4));
        assertThat(value.length()).isLessThan(4096 - 100);
    }

    @Test
    void mo_lai_ca_cu_thi_khong_trung_dong() {
        String session = jwtService.generateToken("bscdha", List.of("RADIOLOGIST"));
        String value = cookie.grant(request(session, null), "1.2.3").getValue();
        value = cookie.grant(request(session, value), "1.2.4").getValue();
        value = cookie.grant(request(session, value), "1.2.3").getValue();
        assertThat(ViewerAccessCookie.studiesOf(read(value))).containsExactly("1.2.4", "1.2.3");
    }

    @Test
    void het_han_cung_luc_voi_phien_dang_nhap() {
        String session = jwtService.generateToken("bscdha", List.of("RADIOLOGIST"));
        ResponseCookie granted = cookie.grant(request(session, null), "1.2.3");
        assertThat(read(granted.getValue()).getExpiration())
                .isEqualTo(jwtService.parse(session).orElseThrow().getExpiration());
    }

    @Test
    void khong_co_phien_dang_nhap_thi_khong_cap() {
        MockHttpServletRequest anonymous = new MockHttpServletRequest();
        assertThatThrownBy(() -> cookie.grant(anonymous, "1.2.3")).isInstanceOf(IllegalStateException.class);
    }

    private Claims read(String value) {
        return cookie.read(request(null, value)).orElseThrow();
    }

    private static String uid(int i) {
        return "1.2.826.0.1.3680043.8.498." + "9".repeat(35) + String.format("%03d", i);
    }

    private static MockHttpServletRequest request(String session, String cookieValue) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        if (session != null) {
            request.addHeader(HttpHeaders.AUTHORIZATION, "Bearer " + session);
        }
        if (cookieValue != null) {
            request.setCookies(new Cookie(ViewerAccessCookie.COOKIE_NAME, cookieValue));
        }
        return request;
    }
}
