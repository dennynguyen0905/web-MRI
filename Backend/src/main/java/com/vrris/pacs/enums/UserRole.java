package com.vrris.pacs.enums;

/** Năm vai trò người dùng của hệ thống. */
public enum UserRole {
    ADMIN,
    CLINICIAN,
    TECHNICIAN,
    RADIOLOGIST,
    APPROVER
    ;

    /** Tiền tố Spring Security gắn trước mã vai trò. */
    public static final String AUTHORITY_PREFIX = "ROLE_";

    /** Tên authority Spring Security tương ứng, ví dụ "ROLE_ADMIN". */
    public String authority() {
        return AUTHORITY_PREFIX + name();
    }

    /** Đổi authority ("ROLE_ADMIN") về enum; trả null nếu không phải một trong năm vai trò. */
    public static UserRole fromAuthority(String authority) {
        if (authority == null || !authority.startsWith(AUTHORITY_PREFIX)) {
            return null;
        }
        String code = authority.substring(AUTHORITY_PREFIX.length());
        for (UserRole role : values()) {
            if (role.name().equals(code)) {
                return role;
            }
        }
        return null;
    }
}
