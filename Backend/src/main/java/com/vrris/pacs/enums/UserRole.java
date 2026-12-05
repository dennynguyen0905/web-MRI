package com.vrris.pacs.enums;

// Phân quyền
public enum UserRole {
    ADMIN,        // 0
    CLINICIAN,    // 1
    TECHNICIAN,   // 2
    RADIOLOGIST,  // 3
    APPROVER      // 4
    ;

    /** Tien to Spring Security gan truoc ma vai tro (ROLE_ADMIN...). */
    public static final String AUTHORITY_PREFIX = "ROLE_";

    /** Ten authority Spring Security tuong ung, vi du "ROLE_ADMIN". */
    public String authority() {
        return AUTHORITY_PREFIX + name();
    }

    /** Doi authority ("ROLE_ADMIN") ve enum; null khi khong phai mot trong 5 vai tro. */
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
