package com.vrris.pacs.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jws;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import javax.crypto.SecretKey;

/**
 * Sinh và kiểm tra JWT, thuật toán HS256.
 *
 * Nội dung token: id người dùng, tên đăng nhập, danh sách vai trò, thời điểm phát và thời điểm hết hạn.
 * Thời hạn mặc định 15 phút. Khóa bí mật dài từ 32 byte, lấy từ cấu hình, không ghi trong code.
 */
@Component
public class JwtService {

    static final String CLAIM_STUDIES = "studies";
    private static final String CLAIM_TOKEN_USE = "token_use";
    private static final String TOKEN_USE_VIEWER = "viewer";

    private final SecretKey key;
    private final long expirationMinutes;

    public JwtService(@Value("${app.security.jwt.secret}") String secret,
                      @Value("${app.security.jwt.expiration-minutes:15}") long expirationMinutes) {
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalArgumentException("JWT secret must be at least 32 bytes for HS256");
        }
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.expirationMinutes = expirationMinutes;
    }

    public String generateToken(Long userId, String username, List<String> roles) {
        Instant now = Instant.now();
        var builder = Jwts.builder()
                .setSubject(userId != null ? String.valueOf(userId) : username)
                .claim("username", username)
                .claim("roles", roles)
                .setIssuedAt(Date.from(now))
                .setExpiration(Date.from(now.plus(expirationMinutes, ChronoUnit.MINUTES)))
                .signWith(key, SignatureAlgorithm.HS256);
        return builder.compact();
    }

    public String generateToken(String username, List<String> roles) {
        return generateToken(null, username, roles);
    }

    /**
     * Token chỉ dùng để xem ảnh, đặt trong cookie HttpOnly (xem {@link ViewerAccessCookie}).
     *
     * Mang claim riêng để hai loại token không thay được cho nhau: token xem ảnh không gọi được API, và
     * token API không mở được cổng ảnh.
     */
    String generateViewerToken(String username, List<String> roles, List<String> studyInstanceUids, Date expiration) {
        return Jwts.builder()
                .setSubject(username)
                .claim(CLAIM_TOKEN_USE, TOKEN_USE_VIEWER)
                .claim("username", username)
                .claim("roles", roles)
                .claim(CLAIM_STUDIES, studyInstanceUids)
                .setIssuedAt(new Date())
                .setExpiration(expiration)
                .signWith(key, SignatureAlgorithm.HS256)
                .compact();
    }

    /** Đọc token API (header Authorization). Token xem ảnh bị từ chối ở đây. */
    public Optional<Claims> parse(String token) {
        return parseSigned(token).filter(claims -> claims.get(CLAIM_TOKEN_USE) == null);
    }

    /** Đọc token xem ảnh (cookie). Token API bị từ chối ở đây. */
    Optional<Claims> parseViewerToken(String token) {
        return parseSigned(token).filter(claims -> TOKEN_USE_VIEWER.equals(claims.get(CLAIM_TOKEN_USE)));
    }

    private Optional<Claims> parseSigned(String token) {
        try {
            Jws<Claims> jws = Jwts.parserBuilder()
                    .setSigningKey(key)
                    .build()
                    .parseClaimsJws(token);
            return Optional.of(jws.getBody());
        } catch (JwtException | IllegalArgumentException ex) {
            return Optional.empty();
        }
    }

    public long getExpirationMinutes() {
        return expirationMinutes;
    }

    public long getExpirationSeconds() {
        return expirationMinutes * 60;
    }
}
