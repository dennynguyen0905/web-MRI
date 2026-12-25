package com.vrris.pacs.security;

import com.vrris.pacs.enums.UserRole;
import io.jsonwebtoken.Claims;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * Đọc Bearer token của request và đặt thông tin xác thực vào SecurityContext nếu token hợp lệ.
 *
 * Không có token hoặc token không hợp lệ thì KHÔNG đặt gì, để cấu hình bảo mật trả về 401.
 */
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final ViewerAccessCookie viewerAccessCookie;

    public JwtAuthenticationFilter(JwtService jwtService, ViewerAccessCookie viewerAccessCookie) {
        this.jwtService = jwtService;
        this.viewerAccessCookie = viewerAccessCookie;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                     HttpServletResponse response,
                                     FilterChain filterChain) throws ServletException, IOException {
        if (request.getRequestURI().equals(request.getContextPath() + ViewerAccessCookie.CHECK_PATH)) {
            // Cổng ảnh hỏi quyền: chỉ xét cookie xem ảnh. Danh sách ca được xem đặt ở details.
            viewerAccessCookie.read(request).ifPresent(c -> {
                UsernamePasswordAuthenticationToken authentication = toAuthentication(c);
                authentication.setDetails(ViewerAccessCookie.studiesOf(c));
                SecurityContextHolder.getContext().setAuthentication(authentication);
            });
            filterChain.doFilter(request, response);
            return;
        }
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header != null && header.startsWith("Bearer ")) {
            String token = header.substring(7);
            Optional<Claims> claims = jwtService.parse(token);
            claims.ifPresent(c -> SecurityContextHolder.getContext().setAuthentication(toAuthentication(c)));
        }
        filterChain.doFilter(request, response);
    }

    private UsernamePasswordAuthenticationToken toAuthentication(Claims claims) {
        String username = claims.get("username", String.class);
        if (username == null || username.isBlank()) {
            username = claims.getSubject();
        }
        @SuppressWarnings("unchecked")
        List<String> roles = claims.get("roles", List.class);
        Collection<GrantedAuthority> authorities = (roles == null ? List.<String>of() : roles).stream()
                .<GrantedAuthority>map(role -> new SimpleGrantedAuthority(UserRole.AUTHORITY_PREFIX + role))
                .toList();
        return new UsernamePasswordAuthenticationToken(username, null, authorities);
    }
}
