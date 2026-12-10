package com.vrris.pacs.security;

import io.jsonwebtoken.Claims;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Test đơn vị cho {@link JwtService} — chạy thẳng, không cần Spring context, không cần Docker.
 *
 * Lý do có file này: bộ nghiệm thu RBAC-02 (`doc/06-rbac-matrix.md`) nói token **hết hạn HOẶC sai
 * chữ ký** đều phải trả 401, nhưng `RbacIntegrationTest` và `AuthControllerTest` mới chỉ thử nhánh
 * "sai chữ ký". Nhánh "hết hạn" trước đây chỉ đúng theo suy luận đọc code
 * ({@code ExpiredJwtException} là con của {@code JwtException} nên bị bắt ở
 * {@code JwtService.parse}), không có test nào chứng minh. Đặt TTL âm là cách dựng được token đã
 * hết hạn mà không phải chờ 15 phút.
 */
class JwtServiceTest {

    /** Đủ 32 byte cho HS256; chỉ dùng trong test, không phải bí mật thật. */
    private static final String TEST_SECRET = "test-secret-chi-dung-trong-unit-test-32b";

    private static JwtService service(long expirationMinutes) {
        return new JwtService(TEST_SECRET, expirationMinutes);
    }

    @Test
    void token_con_han_thi_doc_duoc_dung_claim() {
        JwtService jwt = service(15);
        String token = jwt.generateToken(5L, "bsduyet", List.of("APPROVER"));

        Optional<Claims> claims = jwt.parse(token);
        assertThat(claims).isPresent();
        assertThat(claims.get().getSubject()).isEqualTo("5");
        assertThat(claims.get().get("username")).isEqualTo("bsduyet");
        assertThat(claims.get().get("roles", List.class)).containsExactly("APPROVER");
        assertThat(claims.get().getIssuedAt()).isNotNull();
        assertThat(claims.get().getExpiration()).isNotNull();
    }

    /** RBAC-02, nhánh "hết hạn": TTL âm nghĩa là token sinh ra đã quá hạn ngay lập tức. */
    @Test
    void token_het_han_thi_khong_doc_duoc() {
        JwtService jwt = service(-1);
        String expired = jwt.generateToken(1L, "admin", List.of("ADMIN"));

        assertThat(jwt.parse(expired)).isEmpty();
    }

    /** RBAC-02, nhánh "sai chữ ký": token do khóa khác ký thì không được chấp nhận. */
    @Test
    void token_ky_bang_khoa_khac_thi_khong_doc_duoc() {
        String token = new JwtService("mot-bi-mat-hoan-toan-khac-cung-du-32-byte", 15)
                .generateToken(1L, "admin", List.of("ADMIN"));

        assertThat(service(15).parse(token)).isEmpty();
    }

    @Test
    void chuoi_rac_hoac_rong_thi_khong_doc_duoc_va_khong_nem_loi() {
        JwtService jwt = service(15);
        assertThat(jwt.parse("khong-phai-jwt")).isEmpty();
        assertThat(jwt.parse("token.sai.chu.ky.khong.hop.le")).isEmpty();
        assertThat(jwt.parse("")).isEmpty();
    }

    /** Token KHÔNG được mang dữ liệu bệnh nhân (`doc/09` mục 1.1). */
    @Test
    void token_chi_mang_dinh_danh_nguoi_dung_khong_mang_du_lieu_benh_nhan() {
        JwtService jwt = service(15);
        Claims claims = jwt.parse(jwt.generateToken(4L, "bscdha", List.of("RADIOLOGIST"))).orElseThrow();

        assertThat(claims.keySet())
                .containsExactlyInAnyOrder("sub", "username", "roles", "iat", "exp");
    }

    @Test
    void bi_mat_ngan_hon_32_byte_thi_tu_choi_khoi_tao() {
        assertThatThrownBy(() -> new JwtService("qua-ngan", 15))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("32 bytes");
        assertThatThrownBy(() -> new JwtService(null, 15))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void expires_in_tra_ve_giay_dung_voi_cau_hinh_phut() {
        assertThat(service(15).getExpirationSeconds()).isEqualTo(900);
        assertThat(service(15).getExpirationMinutes()).isEqualTo(15);
    }
}
