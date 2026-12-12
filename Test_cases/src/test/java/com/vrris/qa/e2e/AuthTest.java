package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;

import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/** TC-01 ({@code doc/12} muc 3.1) + US-KTV-09 + RBAC-01/RBAC-02. */
@DisplayName("TC-01 / US-KTV-09: dang nhap 7 tai khoan seed")
class AuthTest extends BaseE2ETest {

    /**
     * Ban Java cua vong {@code for (const acc of Object.values(ACCOUNTS))} trong
     * {@code 01-auth.spec.ts}: moi tai khoan seed mot {@code @Test} rieng de giu nguyen ten test
     * va de moi test co {@link com.microsoft.playwright.BrowserContext} sach.
     */
    private void assertSeedAccountLogsIn(Accounts.Account acc) {
        Worklist.login(page, acc.username());
        // TopBar hien username dang text (khong co data-testid trong toan bo frontend).
        assertThat(page.getByText(acc.username(), new Page.GetByTextOptions().setExact(true)).first())
                .isVisible();
        assertThat(Worklist.column(page, "STT")).isVisible();
    }

    /**
     * ADMIN khong vao worklist nua.
     *
     * Tu 2026-12-09 {@code defaultRouteForUser} day ADMIN sang trung tam quan tri {@code /admin}
     * (nguyen tac phan tach D15: ADMIN dieu hanh ha tang chu khong doc/duyet ket qua lam sang).
     * Test nay chot dung dich den do; cac test worklist khac van dang nhap ADMIN duoc vi
     * {@code Worklist.login} tu di tiep sang worklist.
     */
    @Test
    @DisplayName("admin (ADMIN) dang nhap duoc va vao trung tam quan tri")
    void adminLogsIn() {
        Worklist.loginRaw(page, Accounts.ADMIN.username());

        assertThat(page).hasURL(java.util.regex.Pattern.compile("/admin"));
        assertThat(page.getByText(Accounts.ADMIN.username(),
                new Page.GetByTextOptions().setExact(true)).first()).isVisible();
        assertThat(page.getByText("TRUNG TÂM QUẢN TRỊ HỆ THỐNG").first()).isVisible();

        // Van sang duoc worklist khi can giam sat.
        Worklist.goToWorklist(page);
        assertThat(Worklist.column(page, "STT")).isVisible();
    }

    @Test
    @DisplayName("bslamsang (CLINICIAN) dang nhap duoc va hien dung tai khoan")
    void clinicianLogsIn() {
        assertSeedAccountLogsIn(Accounts.CLINICIAN);
    }

    @Test
    @DisplayName("ktv (TECHNICIAN) dang nhap duoc va hien dung tai khoan")
    void technicianLogsIn() {
        assertSeedAccountLogsIn(Accounts.TECHNICIAN);
    }

    @Test
    @DisplayName("bscdha (RADIOLOGIST) dang nhap duoc va hien dung tai khoan")
    void radiologistLogsIn() {
        assertSeedAccountLogsIn(Accounts.RADIOLOGIST);
    }

    @Test
    @DisplayName("bscdha2 (RADIOLOGIST) dang nhap duoc va hien dung tai khoan")
    void secondRadiologistLogsIn() {
        assertSeedAccountLogsIn(Accounts.RADIOLOGIST_2);
    }

    @Test
    @DisplayName("bsduyet (APPROVER) dang nhap duoc va hien dung tai khoan")
    void approverLogsIn() {
        assertSeedAccountLogsIn(Accounts.APPROVER);
    }

    @Test
    @DisplayName("bsduyet2 (APPROVER) dang nhap duoc va hien dung tai khoan")
    void secondApproverLogsIn() {
        assertSeedAccountLogsIn(Accounts.APPROVER_2);
    }

    @Test
    @DisplayName("US-KTV-09 [401]: sai mat khau bi tu choi, khong vao duoc worklist")
    void wrongPasswordKeepsUserOut() {
        page.navigate("/");
        page.getByPlaceholder("Nhập tên đăng nhập").fill("ktv");
        page.getByPlaceholder("Nhập mật khẩu").fill("mat-khau-sai");
        page.getByRole(AriaRole.BUTTON,
                new Page.GetByRoleOptions().setName("Đăng nhập").setExact(true)).click();
        assertThat(page.getByPlaceholder("Nhập tên đăng nhập")).isVisible();
        assertThat(Worklist.column(page, "STT")).hasCount(0);
        shot("tc01-sai-mat-khau");
    }

    @Test
    @DisplayName("US-KTV-09 [401]: tai khoan khong ton tai bi tu choi")
    void unknownAccountRejected() {
        page.navigate("/");
        page.getByPlaceholder("Nhập tên đăng nhập").fill("khong-ton-tai");
        page.getByPlaceholder("Nhập mật khẩu").fill(Accounts.DEMO_PASSWORD);
        page.getByRole(AriaRole.BUTTON,
                new Page.GetByRoleOptions().setName("Đăng nhập").setExact(true)).click();
        assertThat(page.getByPlaceholder("Nhập tên đăng nhập")).isVisible();
    }

    @Test
    @DisplayName("RBAC-01: chua dang nhap thi khong vao duoc worklist")
    void anonymousCannotReachWorklist() {
        page.navigate("/");
        // RequireAuth chan: man dang nhap, khong co bang worklist.
        assertThat(page.getByRole(AriaRole.HEADING,
                new Page.GetByRoleOptions().setName("Đăng nhập"))).isVisible();
        assertThat(Worklist.column(page, "STT")).hasCount(0);
    }

    @Test
    @DisplayName("dang xuat tra ve man dang nhap")
    void logoutReturnsToLoginScreen() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        page.getByText(Accounts.TECHNICIAN.username(), new Page.GetByTextOptions().setExact(true))
                .first().click();
        page.getByRole(AriaRole.BUTTON,
                new Page.GetByRoleOptions().setName("Đăng xuất").setExact(true)).click();
        assertThat(page.getByPlaceholder("Nhập tên đăng nhập")).isVisible();
    }

    /**
     * Tab mac dinh theo vai tro ({@code WorklistPage.tsx}, yeu cau T30 cua {@code doc/06b} muc 2):
     * RADIOLOGIST va APPROVER duoc chuyen san sang tab "Đã thực hiện" voi tap trang thai rieng.
     */
    @Nested
    @DisplayName("Tab mac dinh theo vai tro")
    class DefaultTabByRole {

        @Test
        @DisplayName("KTV mo o tab \"Cho\"")
        void technicianOpensPendingTab() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            // Tab Cho dung cot rieng: Ma benh nhan / Tuoi chi co o tab nay.
            assertThat(Worklist.column(page, "Mã bệnh nhân")).isVisible();
            assertThat(Worklist.column(page, "Tuổi")).isVisible();
        }

        @Test
        @DisplayName("RADIOLOGIST mo san o tab \"Da thuc hien\"")
        void radiologistOpensDoneTab() {
            Worklist.login(page, Accounts.RADIOLOGIST.username());
            assertThat(Worklist.column(page, "Trạng thái")).isVisible();
            assertThat(Worklist.column(page, "Tuổi")).hasCount(0);
            shot("tab-mac-dinh-radiologist");
        }

        @Test
        @DisplayName("APPROVER mo san o tab \"Da thuc hien\"")
        void approverOpensDoneTab() {
            Worklist.login(page, Accounts.APPROVER.username());
            assertThat(Worklist.column(page, "Trạng thái")).isVisible();
        }
    }
}
