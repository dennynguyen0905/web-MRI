package com.vrris.pacs.support;

import org.springframework.jdbc.core.JdbcTemplate;

/** Tạo tài khoản bác sĩ lâm sàng (kèm vai trò trong DB) cho test quy tắc D34. */
public final class ClinicianAccounts {

    private ClinicianAccounts() {
    }

    public static Long save(JdbcTemplate jdbcTemplate, String username, String fullName) {
        jdbcTemplate.update(
                "INSERT INTO app_user (username, password_hash, full_name, email) VALUES (?, ?, ?, ?)",
                username, "khong-dung-trong-test", fullName, username + "@vr-ris.local");
        jdbcTemplate.update("INSERT IGNORE INTO `role` (code, name) VALUES ('CLINICIAN', 'Bac si lam sang')");
        jdbcTemplate.update("INSERT INTO user_role (user_id, role_id) "
                + "SELECT u.id, r.id FROM app_user u JOIN `role` r ON r.code = 'CLINICIAN' WHERE u.username = ?", username);
        return jdbcTemplate.queryForObject("SELECT id FROM app_user WHERE username = ?", Long.class, username);
    }
}
