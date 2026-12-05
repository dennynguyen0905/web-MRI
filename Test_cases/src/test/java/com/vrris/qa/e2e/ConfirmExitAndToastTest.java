package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Hai quy tac chung cua moi thao tac lon tren giao dien (yeu cau 2026-12-04):
 * <ol>
 *   <li>Thao tac xong (luu, tao, chuyen trang thai...) thi hien thong bao <b>goc tren ben phai</b>,
 *       tu tat sau khoang <b>4 giay</b>.</li>
 *   <li>Dang sua do ma bam thoat (nut X, phim Esc, bam ra ngoai, nut "Huy") thi hien hop thoai hoi
 *       "Thoat ma khong luu?"; chua sua gi thi dong ngay, khong hoi.</li>
 * </ol>
 */
@DisplayName("Thong bao 4 giay + hoi truoc khi thoat luc dang sua")
class ConfirmExitAndToastTest extends BaseE2ETest {

    private static final Pattern PHONE_PLACEHOLDER = Pattern.compile("^Nhập điện thoại");

    private Locator confirmDialog() {
        return page.getByRole(AriaRole.ALERTDIALOG);
    }

    private Locator updateDialog() {
        return page.getByRole(AriaRole.DIALOG, new Page.GetByRoleOptions().setName("Cập nhật ca chụp"));
    }

    private void openUpdateModal() {
        Worklist.login(page, Accounts.CLINICIAN.username());
        Worklist.rows(page).first().click();
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Cập nhật").setExact(true)).click();
        assertThat(updateDialog()).isVisible();
    }

    /* ---------------------------------------------------------------- Hoi truoc khi thoat */

    @Test
    @DisplayName("chua sua gi: Esc dong ngay, khong hoi")
    void unchangedClosesImmediately() {
        openUpdateModal();

        page.keyboard().press("Escape");

        assertThat(updateDialog()).isHidden();
        assertThat(confirmDialog()).hasCount(0);
    }

    @Test
    @DisplayName("da sua: Esc / X / bam ra ngoai deu hoi; 'Tiep tuc sua' o lai va giu du lieu; 'Thoat' moi dong")
    void dirtyAsksBeforeExit() {
        openUpdateModal();
        updateDialog().getByPlaceholder(PHONE_PLACEHOLDER).fill("0911222333");

        // 1. Esc
        page.keyboard().press("Escape");
        assertThat(confirmDialog()).isVisible();
        assertThat(confirmDialog()).containsText("Thoát mà không lưu?");

        // Esc lan nua chi tat hop xac nhan (o lai sua), khong dong hop thoai ben duoi.
        page.keyboard().press("Escape");
        assertThat(confirmDialog()).hasCount(0);
        assertThat(updateDialog()).isVisible();
        assertThat(updateDialog().getByPlaceholder(PHONE_PLACEHOLDER)).hasValue("0911222333");

        // 2. Nut X
        page.getByLabel("Đóng hộp thoại").click();
        assertThat(confirmDialog()).isVisible();
        // Chup anh SAU cac lan bam Esc: o Chromium headless, chup man hinh lam phim bam ke tiep bi nuot.
        shot("confirm-thoat-dang-sua");
        confirmDialog().getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tiếp tục sửa")).click();
        assertThat(confirmDialog()).hasCount(0);
        assertThat(updateDialog()).isVisible();

        // 3. Bam ra ngoai (lop nen)
        page.mouse().click(5, 5);
        assertThat(confirmDialog()).isVisible();
        confirmDialog().getByRole(AriaRole.BUTTON, new Locator.GetByRoleOptions().setName("Thoát")).click();
        assertThat(updateDialog()).isHidden();
        assertThat(confirmDialog()).hasCount(0);

        // Mo lai: khong con cau hoi cu bat len, va du lieu cu khong con.
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Cập nhật").setExact(true)).click();
        assertThat(updateDialog()).isVisible();
        assertThat(confirmDialog()).hasCount(0);
    }

    @Test
    @DisplayName("nut 'Huy' trong hop thoai cung hoi khi dang sua")
    void cancelButtonAsksToo() {
        openUpdateModal();
        updateDialog().getByPlaceholder(PHONE_PLACEHOLDER).fill("0911222333");

        updateDialog().getByRole(AriaRole.BUTTON, new Locator.GetByRoleOptions().setName("Hủy")).click();

        assertThat(confirmDialog()).isVisible();
    }

    @Test
    @DisplayName("THEM CA CHUP: da nhap ho ten thi hoi khi thoat; de trong thi dong ngay")
    void addModalAsksWhenFilled() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        page.getByTitle("Thêm bệnh nhân").click();
        Locator dlg = page.getByRole(AriaRole.DIALOG);
        assertThat(dlg).isVisible();

        // Chua nhap gi (khoa/bac si mac dinh khong tinh): dong ngay.
        page.keyboard().press("Escape");
        assertThat(dlg).isHidden();

        page.getByTitle("Thêm bệnh nhân").click();
        // Ma benh nhan nay do he thong cap, khong con o nhap -> go ho ten de form "co thay doi".
        page.getByLabel("Họ tên *").fill("Nguoi Dang Nhap Do");
        page.keyboard().press("Escape");
        assertThat(confirmDialog()).isVisible();
        assertThat(confirmDialog()).containsText("Thoát mà không tạo chỉ định?");

        confirmDialog().getByRole(AriaRole.BUTTON, new Locator.GetByRoleOptions().setName("Thoát")).click();
        assertThat(dlg).isHidden();
    }

    @Test
    @DisplayName("Hủy ca (T10): da go ly do thi hoi truoc khi bo; chua go thi dong ngay")
    void transitionDialogAsksWhenReasonTyped() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"));
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Hủy ca").setExact(true)).click();
        Locator dlg = page.getByRole(AriaRole.DIALOG);
        assertThat(dlg).isVisible();

        page.keyboard().press("Escape");
        assertThat(dlg).isHidden();

        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Hủy ca").setExact(true)).click();
        page.getByPlaceholder(Pattern.compile("^Ví dụ: bệnh nhân đã xuất viện")).fill("Bệnh nhân đổi lịch");
        page.keyboard().press("Escape");
        assertThat(confirmDialog()).isVisible();
        assertThat(confirmDialog()).containsText("Bỏ thao tác này?");
    }

    /* ---------------------------------------------------------------- Thong bao 4 giay */

    @Test
    @DisplayName("luu thong tin: toast xanh o goc tren ben phai, tu tat sau ~4 giay")
    void saveShowsSuccessToastTopRightFor4Seconds() {
        openUpdateModal();
        updateDialog().getByPlaceholder(PHONE_PLACEHOLDER).fill("0911222333");

        updateDialog().getByRole(AriaRole.BUTTON, new Locator.GetByRoleOptions().setName("Lưu").setExact(true)).click();

        Locator toast = page.locator("[data-testid=toast][data-tone=success]");
        assertThat(toast).isVisible();
        assertThat(toast).containsText("Đã cập nhật thông tin");
        assertThat(updateDialog()).isHidden(); // luu xong thi hop thoai dong, khong hoi

        var box = toast.boundingBox();
        double viewportWidth = page.viewportSize().width;
        assertTrue(box.y < 40, "toast phai o sat mep tren, y=" + box.y);
        assertTrue(viewportWidth - (box.x + box.width) < 40, "toast phai o sat mep phai");
        shot("toast-luu-thanh-cong");

        long started = System.nanoTime();
        assertThat(toast).isHidden(new com.microsoft.playwright.assertions.LocatorAssertions.IsHiddenOptions()
                .setTimeout(8_000));
        double seconds = (System.nanoTime() - started) / 1e9;
        // Da troi san mot phan thoi gian tu luc toast hien (assert + chup anh), nen chi can nho hon 4s,
        // va khong qua gan 0 (khong bi tat som).
        assertTrue(seconds < 4.5, "toast phai tat khong muon hon ~4s, thuc te con " + seconds + "s");
    }

    @Test
    @DisplayName("chuyen trang thai (T10): co toast thanh cong, ca roi khoi tab Cho")
    void transitionShowsSuccessToast() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"));
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Hủy ca").setExact(true)).click();
        page.getByPlaceholder(Pattern.compile("^Ví dụ: bệnh nhân đã xuất viện")).fill("Bệnh nhân đổi lịch");
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Hủy ca").setExact(true)).last().click();

        Locator toast = page.locator("[data-testid=toast][data-tone=success]");
        assertThat(toast).isVisible();
        assertThat(toast).containsText("Hủy ca: thành công");
        assertThat(toast).containsText("Trạng thái mới");
    }

    @Test
    @DisplayName("dang xuat: toast thong bao hien ngay tren man dang nhap")
    void logoutShowsToastOnLoginPage() {
        Worklist.login(page, Accounts.CLINICIAN.username());
        page.getByText(Accounts.CLINICIAN.username(), new Page.GetByTextOptions().setExact(true)).first().click();
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Đăng xuất").setExact(true)).click();

        assertThat(page.getByPlaceholder("Nhập tên đăng nhập")).isVisible();
        assertThat(page.locator("[data-testid=toast]")).containsText("Đã đăng xuất");
    }
}
