package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import java.util.List;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * TC-16 ({@code doc/12} muc 3.1): worklist phai dem du 7 nhom trang thai, ke ca {@code CANCELLED}.
 *
 * <p>Phan bo giao dien: {@code SCHEDULED} la tab "Chờ" (co so dem tren tab); 6 trang thai con lai
 * la checkbox tren thanh loc, moi cai kem so dem.
 */
@DisplayName("TC-16: dem du 7 nhom trang thai")
class StatusCountsTest extends BaseE2ETest {

    private static final List<String> DONE_LABELS =
            List.of("Chưa đọc", "Đang đọc", "Đọc xong", "Đang duyệt", "Duyệt xong", "Đã hủy");

    /** So dem hien o dang {@code (12)} hoac {@code (1.2k)}. */
    private static final Pattern COUNT = Pattern.compile("\\((\\d+(\\.\\d+)?k?)\\)");

    private void openDoneTab() {
        page.getByRole(AriaRole.TAB,
                new Page.GetByRoleOptions().setName("Đã thực hiện").setExact(true)).click();
    }

    @Test
    @DisplayName("tab \"Cho\" hien so dem SCHEDULED")
    void pendingTabShowsScheduledCount() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator tab = page.getByRole(AriaRole.TAB,
                new Page.GetByRoleOptions().setName(Pattern.compile("^Chờ \\(")));
        assertThat(tab).isVisible();
        assertTrue(Pattern.compile("^Chờ \\((\\d+(\\.\\d+)?k?)\\)$").matcher(tab.innerText()).matches(),
                "tab Cho phai co dang \"Chờ (n)\", dang nhan duoc: " + tab.innerText());
    }

    @Test
    @DisplayName("thanh loc co du 6 trang thai cua tab \"Da thuc hien\" + checkbox \"Tất cả\"")
    void filterBarHasAllSixStatusesPlusSelectAll() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        openDoneTab();
        for (String label : DONE_LABELS) {
            // Thong diep goc: `thieu checkbox trang thai "<label>"` — Playwright Java khong cho
            // gan message rieng cho assert tren Locator, nen ghi lai o day.
            assertThat(page.getByRole(AriaRole.CHECKBOX,
                    new Page.GetByRoleOptions().setName(Pattern.compile("^" + label))))
                    .hasCount(1);
        }
        assertThat(page.getByRole(AriaRole.CHECKBOX,
                new Page.GetByRoleOptions().setName(Pattern.compile("^Tất cả")))).hasCount(1);
        shot("tc16-thanh-loc-trang-thai");
    }

    @Test
    @DisplayName("moi trang thai hien so dem dang (n)")
    void everyStatusShowsACount() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        openDoneTab();
        for (String label : DONE_LABELS) {
            Locator row = page.locator("label").filter(new Locator.FilterOptions()
                    .setHasText(Pattern.compile("^" + label + "\\s*\\("))).first();
            assertTrue(COUNT.matcher(row.innerText()).find(),
                    "so dem cua \"" + label + "\": " + row.innerText());
        }
    }

    @Test
    @DisplayName("TC-16: trang thai CANCELLED co du lieu that -> dem du 7/7 nhom")
    void cancelledStatusHasRealSeedData() {
        // Truoc 2026-11-26, `mock/seed.ts` khong co ca CANCELLED nao (loi DATA-01), nen bo loc
        // "Đã hủy" luon rong va TC-16 chi kiem duoc 6/7 nhom. Nay seed da co ca id=12.
        Worklist.login(page, Accounts.TECHNICIAN.username());
        openDoneTab();
        Locator cancelled = page.locator("label").filter(new Locator.FilterOptions()
                .setHasText(Pattern.compile("^Đã hủy\\s*\\("))).first();
        // Bo dem nap bang mot loi goi API rieng (`useStatusCounts`) nen phai cho — doc innerText
        // mot lan la test giong, de do oan. Thong diep goc: `bo loc "Đã hủy" phai dem duoc it nhat
        // 1 ca`.
        assertThat(cancelled).hasText(Pattern.compile("Đã hủy\\s*\\([1-9]\\d*\\)"));
        shot("tc16-da-huy-co-du-lieu");
    }

    @Test
    @DisplayName("TC-16: loc \"Đã hủy\" ra dung hang, ca da huy van tra cuu duoc")
    void cancelledFilterReturnsRows() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertTrue(Worklist.selectRowWithStatus(page, "Đã hủy"), "khong co ca CANCELLED trong seed");
        // Ca da huy KHONG duoc bien mat khoi giao dien (`doc/12` TC-16).
        assertThat(Worklist.rows(page)).not().hasCount(0);
        assertThat(Worklist.mainTable(page).getByText("Đã hủy").first()).isVisible();
        shot("tc16-loc-da-huy");
    }
}
