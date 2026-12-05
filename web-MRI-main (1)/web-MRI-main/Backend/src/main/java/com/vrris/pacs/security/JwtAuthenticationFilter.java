package com.vrris.pacs.security;

import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.enu.UserRole;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.Role;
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
 * Doc Bearer token, dat Authentication vao SecurityContext neu token hop le. Khong co token hoac
 * token khong hop le -> khong dat Authentication, de SecurityConfig.anyRequest().authenticated()
 * tra 401 (xem security.RestAuthenticationEntryPoint).
 *
 * Tu 2026-12-05 (IN-13, doc/15 muc 1 "RBAC day du tra DB"): token do POST /auth/login phat co
 * sub = app_user.id (so). Voi token nay, DB la NGUON QUYEN DUY NHAT:
 * <ul>
 *   <li>app_user khong con hoac is_active = 0 -> khong xac thuc -> 401 (khoa tai khoan co hieu luc
 *       ngay, khong phai cho token het han 15 phut);</li>
 *   <li>vai tro lay tu user_role hien tai, KHONG tin claim "roles" trong token (go vai tro co hieu
 *       luc ngay).</li>
 * </ul>
 * Doi lai mot truy van app_user (kem role, EAGER) moi request - chap nhan duoc o quy mo do an.
 *
 * ❓ No ky thuat: token co sub KHONG phai so chi sinh ra tu JwtService#generateToken(String, List)
 * (dung trong test, chua co user trong DB) - van doc claim nhu truoc. Muon tao duoc token nay van
 * phai co secret nen khong mo them lo hong; khi chuyen het test sang user that thi bo nhanh nay.
 */
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final AppUserDao appUserDao;

    public JwtAuthenticationFilter(JwtService jwtService, AppUserDao appUserDao) {
        this.jwtService = jwtService;
        this.appUserDao = appUserDao;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                     HttpServletResponse response,
                                     FilterChain filterChain) throws ServletException, IOException {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header != null && header.startsWith("Bearer ")) {
            String token = header.substring(7);
            jwtService.parse(token)
                    .flatMap(this::toAuthentication)
                    .ifPresent(auth -> SecurityContextHolder.getContext().setAuthentication(auth));
        }
        filterChain.doFilter(request, response);
    }

    private Optional<UsernamePasswordAuthenticationToken> toAuthentication(Claims claims) {
        Long userId = parseUserId(claims.getSubject());
        if (userId != null) {
            return appUserDao.findById(userId)
                    .filter(user -> Boolean.TRUE.equals(user.getIsActive()))
                    .map(JwtAuthenticationFilter::fromDatabase);
        }
        return Optional.of(fromClaims(claims));
    }

    private static UsernamePasswordAuthenticationToken fromDatabase(AppUser user) {
        List<String> roles = user.getRoles().stream().map(Role::getCode).toList();
        return new UsernamePasswordAuthenticationToken(user.getUsername(), null, authorities(roles));
    }

    private static UsernamePasswordAuthenticationToken fromClaims(Claims claims) {
        String username = claims.get("username", String.class);
        if (username == null || username.isBlank()) {
            username = claims.getSubject();
        }
        @SuppressWarnings("unchecked")
        List<String> roles = claims.get("roles", List.class);
        return new UsernamePasswordAuthenticationToken(username, null, authorities(roles));
    }

    private static Collection<GrantedAuthority> authorities(List<String> roles) {
        return (roles == null ? List.<String>of() : roles).stream()
                .<GrantedAuthority>map(role -> new SimpleGrantedAuthority(UserRole.AUTHORITY_PREFIX + role))
                .toList();
    }

    static Long parseUserId(String subject) {
        if (subject == null || subject.isBlank() || !subject.chars().allMatch(Character::isDigit)) {
            return null;
        }
        try {
            return Long.valueOf(subject);
        } catch (NumberFormatException ex) {
            return null;
        }
    }
}
