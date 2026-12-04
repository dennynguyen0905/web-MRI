package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;

import com.microsoft.playwright.options.AriaRole;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Smoke: app len duoc, dang nhap duoc, worklist hien du. Fail o day thi moi test sau vo nghia. */
@DisplayName("Smoke")
class SmokeTest extends BaseE2ETest {

    @Test
    @DisplayName("man dang nhap render duoc")
    void loginScreenRenders() {
        page.navigate("/");
        assertThat(page.getByRole(AriaRole.HEADING,
                new com.microsoft.playwright.Page.GetByRoleOptions().setName("Đăng nhập"))).isVisible();
        assertThat(page.getByPlaceholder("Nhập tên đăng nhập")).isVisible();
        shot("smoke-login");
    }

    @Test
    @DisplayName("dang nhap sai mat khau bi tu choi")
    void wrongPasswordRejected() {
        page.navigate("/");
        page.getByPlaceholder("Nhập tên đăng nhập").fill("ktv");
        page.getByPlaceholder("Nhập mật khẩu").fill("sai-mat-khau");
        page.getByRole(AriaRole.BUTTON,
                new com.microsoft.playwright.Page.GetByRoleOptions().setName("Đăng nhập").setExact(true)).click();
        assertThat(page.getByPlaceholder("Nhập tên đăng nhập")).isVisible();
        shot("smoke-login-sai-mat-khau");
    }

    @Test
    @DisplayName("dang nhap KTV vao duoc worklist")
    void technicianReachesWorklist() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        // Worklist co 2 bang: bang chinh (STT/Ma benh nhan/...) va bang phieu lien quan o panel.
        assertThat(Worklist.mainTable(page)).isVisible();
        assertThat(Worklist.column(page, "Mã bệnh nhân")).isVisible();
        shot("smoke-worklist-ktv");
    }
}
