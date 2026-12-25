package com.vrris.pacs.security;

import io.jsonwebtoken.Claims;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * Cookie cho phép trình duyệt tải ảnh của những ca mà người dùng đã mở từ RIS.
 *
 * OHIF là trang riêng, tự gọi DICOMweb nên không gắn được header Authorization. Cổng ảnh (nginx, xem
 * deploy/docker/viewer-gateway.conf) hỏi backend ở {@code GET /viewer-access} trước mỗi lần trả ảnh, và
 * backend trả lời dựa trên cookie này:
 * <ul>
 *   <li>chỉ được cấp khi gọi viewer-link, nên mỗi ca xem được đều đã có dòng audit VIEW_IMAGE;</li>
 *   <li>chỉ mở đúng các ca trong danh sách, biết StudyInstanceUID của ca khác cũng không lấy được ảnh;</li>
 *   <li>hết hạn cùng lúc với phiên đăng nhập, và bị xóa khi đăng nhập lại hoặc đăng xuất.</li>
 * </ul>
 */
@Component
public class ViewerAccessCookie {

    public static final String COOKIE_NAME = "vrris_viewer";
    /** Endpoint cổng ảnh hỏi quyền; là nơi duy nhất nhận cookie này thay cho header Authorization. */
    public static final String CHECK_PATH = "/viewer-access";
    /** Số ca gần nhất còn xem được. Giới hạn để cookie không vượt 4 KB. */
    static final int MAX_STUDIES = 20;

    private static final String BEARER = "Bearer ";

    private final JwtService jwtService;

    public ViewerAccessCookie(JwtService jwtService) {
        this.jwtService = jwtService;
    }

    /** Thêm một ca vào danh sách được xem của phiên hiện tại. */
    public ResponseCookie grant(HttpServletRequest request, String studyInstanceUid) {
        Claims session = sessionOf(request)
                .orElseThrow(() -> new IllegalStateException("Chi cap quyen xem anh cho request da dang nhap"));
        String username = session.get("username", String.class);

        // Cookie của người dùng trước trên cùng máy không được cộng dồn sang người hiện tại.
        List<String> studies = new ArrayList<>(read(request)
                .filter(c -> username.equals(c.get("username", String.class)))
                .map(ViewerAccessCookie::studiesOf)
                .orElse(List.of()));
        studies.remove(studyInstanceUid);
        studies.add(studyInstanceUid);
        if (studies.size() > MAX_STUDIES) {
            studies = studies.subList(studies.size() - MAX_STUDIES, studies.size());
        }

        @SuppressWarnings("unchecked")
        List<String> roles = session.get("roles", List.class);
        String token = jwtService.generateViewerToken(username, roles == null ? List.of() : roles,
                List.copyOf(studies), session.getExpiration());
        // Không đặt Max-Age: đóng trình duyệt là mất.
        return base(request, token).build();
    }

    /** Xóa quyền xem ảnh khỏi trình duyệt. */
    public ResponseCookie clear(HttpServletRequest request) {
        return base(request, "").maxAge(0).build();
    }

    /** Nội dung cookie nếu còn hợp lệ. */
    Optional<Claims> read(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return Optional.empty();
        }
        return Arrays.stream(cookies)
                .filter(c -> COOKIE_NAME.equals(c.getName()))
                .map(c -> jwtService.parseViewerToken(c.getValue()))
                .flatMap(Optional::stream)
                .findFirst();
    }

    @SuppressWarnings("unchecked")
    static List<String> studiesOf(Claims claims) {
        List<String> studies = claims.get(JwtService.CLAIM_STUDIES, List.class);
        return studies == null ? List.of() : studies;
    }

    private Optional<Claims> sessionOf(HttpServletRequest request) {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        return header != null && header.startsWith(BEARER)
                ? jwtService.parse(header.substring(BEARER.length()))
                : Optional.empty();
    }

    private static ResponseCookie.ResponseCookieBuilder base(HttpServletRequest request, String value) {
        return ResponseCookie.from(COOKIE_NAME, value)
                .httpOnly(true)
                .secure(isHttps(request))
                .sameSite("Strict")
                .path("/");
    }

    /** TLS kết thúc ở Cloudflare hoặc Ingress nên phải đọc cả X-Forwarded-Proto. */
    private static boolean isHttps(HttpServletRequest request) {
        return request.isSecure() || "https".equalsIgnoreCase(request.getHeader("X-Forwarded-Proto"));
    }
}
