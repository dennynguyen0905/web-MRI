package com.vrris.pacs.service.impl;

import com.vrris.pacs.audit.AuditContext;
import com.vrris.pacs.audit.Audited;
import com.vrris.pacs.dao.AppUserDao;
import com.vrris.pacs.dto.request.LoginRequest;
import com.vrris.pacs.dto.response.CurrentUserResponse;
import com.vrris.pacs.dto.response.LoginResponse;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.model.AppUser;
import com.vrris.pacs.model.Role;
import com.vrris.pacs.security.JwtService;
import com.vrris.pacs.service.AuthService;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import static com.vrris.pacs.service.impl.ServiceSupport.currentUser;

/**
 * Đăng nhập và phát JWT.
 *
 * Chính sách khóa: sai 5 lần thì khóa 15 phút theo tên đăng nhập. Bộ đếm đặt trong bộ nhớ nên mất khi
 * khởi động lại và KHÔNG chia sẻ giữa nhiều replica — nếu tăng số replica thì phải chuyển sang CSDL
 * hoặc Redis. Bản ghi tự hết hạn sau khoảng khóa kể từ lần sai cuối; khi số tên đăng nhập đang theo dõi
 * đạt 10.000 thì dọn các bản ghi đã hết hạn (không phải trần cứng: bản ghi còn hạn vẫn được giữ).
 */
@Service
public class AuthServiceImpl implements AuthService {

    private static final String INVALID_CREDENTIALS_MSG = "Tên đăng nhập hoặc mật khẩu không đúng";
    private static final int MAX_FAILED_ATTEMPTS = 5;
    private static final long LOCKOUT_DURATION_MINUTES = 15;
    private static final int MAX_TRACKED_USERNAMES = 10_000;

    private final AppUserDao appUserDao;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final Map<String, AttemptInfo> loginAttempts = new ConcurrentHashMap<>();
    /**
     * Hash giả, dùng để vẫn chạy phép so khớp mật khẩu khi tên đăng nhập không tồn tại hoặc bị vô hiệu hóa.
     *
     * Nhờ vậy thời gian phản hồi giống hệt trường hợp sai mật khẩu, không thể dùng cách đo thời gian để
     * dò xem tên đăng nhập nào có thật.
     */
    private final String dummyPasswordHash;

    /** Khởi tạo với DAO người dùng, bộ mã hóa mật khẩu, JwtService; tạo sẵn hash giả. */
    public AuthServiceImpl(AppUserDao appUserDao, PasswordEncoder passwordEncoder, JwtService jwtService) {
        this.appUserDao = appUserDao;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.dummyPasswordHash = passwordEncoder.encode("vr-ris-timing-equalizer-not-a-real-password");
    }

    /**
     * Đăng nhập: kiểm tài khoản có đang bị khóa tạm, so khớp mật khẩu, rồi phát JWT.
     *
     * Mọi trường hợp thất bại đều trả cùng một thông báo 401, không tiết lộ tên đăng nhập có tồn tại.
     */
    @Override
    @Audited(action = AuditAction.LOGIN, entityType = AuditEntityType.APP_USER)
    @Transactional(readOnly = true)
    public LoginResponse login(LoginRequest request) {
        String username = request.getUsername().trim();
        // Ghi người thực hiện cho dòng audit LOGIN hoặc LOGIN_FAILED: lúc đăng nhập chưa có SecurityContext.
        AuditContext.recordActorUsername(username);

        if (isAccountLocked(username)) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", INVALID_CREDENTIALS_MSG);
        }

        AppUser user = appUserDao.findByUsername(username).orElse(null);
        boolean usable = user != null && Boolean.TRUE.equals(user.getIsActive());
        boolean passwordOk = passwordEncoder.matches(request.getPassword(),
                usable ? user.getPasswordHash() : dummyPasswordHash);
        if (!usable || !passwordOk) {
            recordFailedAttempt(username);
            throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", INVALID_CREDENTIALS_MSG);
        }

        loginAttempts.remove(key(username));

        CurrentUserResponse userResponse = toCurrentUserResponse(user);
        String token = jwtService.generateToken(user.getId(), user.getUsername(), userResponse.getRoles());

        AuditContext.recordActorUsername(user.getUsername());
        AuditContext.recordEntityId(user.getId());

        return new LoginResponse(token, "Bearer", jwtService.getExpirationSeconds(), userResponse);
    }

    /** Thông tin người đang đăng nhập, lấy từ token đã được xác thực. */
    @Override
    @Transactional(readOnly = true)
    public CurrentUserResponse getCurrentUser() {
        AppUser user = currentUser(appUserDao)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Chua dang nhap hoac token khong hop le"));
        return toCurrentUserResponse(user);
    }

    /** Service không làm gì vì JWT là stateless; frontend tự xóa token, AuthController xóa cookie xem ảnh. */
    @Override
    public void logout() {
        // Stateless JWT: frontend xóa token, token tự hết hạn theo TTL.
    }

    /** Map người dùng sang DTO kèm danh sách mã vai trò đã sắp xếp. */
    private CurrentUserResponse toCurrentUserResponse(AppUser user) {
        List<String> roleCodes = user.getRoles().stream()
                .map(Role::getCode)
                .sorted()
                .toList();
        return new CurrentUserResponse(
                user.getId(),
                user.getUsername(),
                user.getFullName(),
                user.getEmail(),
                user.getDepartmentId(),
                roleCodes);
    }

    /** Chuẩn hóa tên đăng nhập về chữ thường để làm khóa cho bộ đếm số lần sai. */
    private static String key(String username) {
        return username.toLowerCase(Locale.ROOT);
    }

    /** Tài khoản có đang bị khóa tạm hay không; dọn bản ghi nếu đã hết hạn. */
    private boolean isAccountLocked(String username) {
        String key = key(username);
        AttemptInfo info = loginAttempts.get(key);
        if (info == null) {
            return false;
        }
        Instant now = Instant.now();
        if (info.lockedUntil() != null && now.isBefore(info.lockedUntil())) {
            return true;
        }
        if (info.isExpired(now)) {
            loginAttempts.remove(key, info);
        }
        return false;
    }

    /** Ghi nhận một lần đăng nhập sai, khóa tạm nếu vượt số lần cho phép, và dọn bớt bản ghi hết hạn. */
    private void recordFailedAttempt(String username) {
        Instant now = Instant.now();
        if (loginAttempts.size() >= MAX_TRACKED_USERNAMES) {
            loginAttempts.entrySet().removeIf(e -> e.getValue().isExpired(now));
        }
        loginAttempts.compute(key(username), (k, current) -> {
            // Bản ghi đã hết hạn (không còn bị khóa và không sai thêm trong 15 phút): đếm lại từ đầu.
            AttemptInfo base = current == null || current.isExpired(now) ? null : current;
            int count = (base == null ? 0 : base.failedCount()) + 1;
            Instant lockedUntil = count >= MAX_FAILED_ATTEMPTS
                    ? now.plus(LOCKOUT_DURATION_MINUTES, ChronoUnit.MINUTES)
                    : (base == null ? null : base.lockedUntil());
            return new AttemptInfo(count, lockedUntil, now);
        });
    }

    private record AttemptInfo(int failedCount, Instant lockedUntil, Instant lastFailedAt) {

        /** Hết hạn khi không còn bị khóa VÀ đã quá lâu không có lần sai mới. */
        boolean isExpired(Instant now) {
            boolean lockOver = lockedUntil == null || !now.isBefore(lockedUntil);
            boolean stale = lastFailedAt.plus(LOCKOUT_DURATION_MINUTES, ChronoUnit.MINUTES).isBefore(now);
            return lockOver && stale;
        }
    }
}
