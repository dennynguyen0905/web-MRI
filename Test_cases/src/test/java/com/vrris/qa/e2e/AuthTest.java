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

/** TC-01 ({@code doc/12} mục 3.1) + US-KTV-09 + RBAC-01/RBAC-02. */
@DisplayName("TC-01 / US-KTV-09: dang nhap 7 tai khoan seed")
class AuthTest extends BaseE2ETest {

    /**
     * Bản Java của vòng {@code for (const acc of Object.values(ACCOUNTS))} trong
     * {@code 01-auth.spec.ts}: mỗi tài khoản seed một {@code @Test} riêng để giữ nguyên tên test
     * và để mỗi test có {@link com.microsoft.playwright.BrowserContext} sạch.
     */
    private void assertSeedAccountLogsIn(Accounts.Account acc) {
        Worklist.login(page, acc.username());
        // TopBar hiện username dạng text (không có data-testid riêng cho nó).
        assertThat(page.getByText(acc.username(), new Page.GetByTextOptions().setExact(true)).first())
                .isVisible();
        assertThat(Worklist.column(page, "STT")).isVisible();
    }

    /**
     * ADMIN không vào worklist nữa.
     *
     * Từ 2026-12-09 {@code defaultRouteForUser} đẩy ADMIN sang trung tâm quản trị {@code /admin}
     * (nguyên tắc phân tách D15: ADMIN điều hành hạ tầng chứ không đọc/duyệt kết quả lâm sàng).
     * Test này chốt đúng đích đến đó; các test worklist khác vẫn đăng nhập ADMIN được vì
     * {@code Worklist.login} tự đi tiếp sang worklist.
     */
    @Test
    @DisplayName("admin (ADMIN) dang nhap duoc va vao trung tam quan tri")
    void adminLogsIn() {
        Worklist.loginRaw(page, Accounts.ADMIN.username());

        assertThat(page).hasURL(java.util.regex.Pattern.compile("/admin"));
        assertThat(page.getByText(Accounts.ADMIN.username(),
                new Page.GetByTextOptions().setExact(true)).first()).isVisible();
        assertThat(page.getByText("TRUNG TÂM QUẢN TRỊ HỆ THỐNG").first()).isVisible();

        // Vẫn sang được worklist khi cần giám sát.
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
        // RequireAuth chặn: màn đăng nhập, không có bảng worklist.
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
     * Tab mặc định theo vai trò ({@code WorklistPage.tsx}, yêu cầu T30 của {@code doc/06b} mục 2):
     * RADIOLOGIST và APPROVER được chuyển sẵn sang tab "Đã thực hiện" với tập trạng thái riêng.
     */
    @Nested
    @DisplayName("Tab mac dinh theo vai tro")
    class DefaultTabByRole {

        @Test
        @DisplayName("KTV mo o tab \"Cho\"")
        void technicianOpensPendingTab() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            // Tab Chờ dùng cột riêng: Mã bệnh nhân / Tuổi chỉ có ở tab này.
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
