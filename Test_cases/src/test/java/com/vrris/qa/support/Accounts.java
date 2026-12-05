package com.vrris.qa.support;

import java.util.List;
import java.util.Map;

/**
 * 7 tai khoan seed V7/V8 ({@code doc/12} muc 3.2.1, doi chieu
 * {@code Frontend/src/shared/api/mock/seed.ts}).
 *
 * <p>Mat khau chung la mat khau demo cua du lieu gia, <b>khong</b> phai bi mat that — no nam san
 * trong ma nguon mock va hien ngay tren man dang nhap.
 */
public final class Accounts {

    public static final String DEMO_PASSWORD = "123456";

    public record Account(String username, String role, String fullName) {}

    public static final Account ADMIN = new Account("admin", "ADMIN", "Quản trị viên (demo)");
    public static final Account CLINICIAN = new Account("bslamsang", "CLINICIAN", "BS. Lâm Sàng (demo)");
    public static final Account TECHNICIAN = new Account("ktv", "TECHNICIAN", "KTV. Kỹ Thuật (demo)");
    public static final Account RADIOLOGIST = new Account("bscdha", "RADIOLOGIST", "BS. CĐHA (demo)");
    public static final Account RADIOLOGIST_2 = new Account("bscdha2", "RADIOLOGIST", "BS. CĐHA Hai (demo)");
    public static final Account APPROVER = new Account("bsduyet", "APPROVER", "BS. Duyệt (demo)");
    public static final Account APPROVER_2 = new Account("bsduyet2", "APPROVER", "BS. Duyệt Hai (demo)");

    public static final List<Account> ALL =
            List.of(ADMIN, CLINICIAN, TECHNICIAN, RADIOLOGIST, RADIOLOGIST_2, APPROVER, APPROVER_2);

    /** Benh nhan seed theo do chinh xac ngay sinh (TC-09). */
    public static final Map<String, Object> SEED_PATIENTS = Map.of(
            "dobDay", "BN2608436",
            "dobMonth", "BN2608484",
            "dobYear", List.of("BN2608473", "BN2608618"),
            "dobNull", "BN2608553");

    private Accounts() {}
}
