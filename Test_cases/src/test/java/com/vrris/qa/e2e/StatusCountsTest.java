package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.options.AriaRole;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * TC-16 ({@code doc/12} mục 3.1): worklist phải đếm đủ 7 nhóm trạng thái, kể cả {@code CANCELLED}.
 *
 * <p>Phân bố giao diện (từ 2026-12-26): thanh trạng thái chỉ còn 5 tab — "Tất cả", "Chờ chụp / Chờ
 * đọc" ({@code SCHEDULED + UNREAD + READING}), "Đang duyệt" ({@code READ + APPROVING}), "Duyệt xong"
 * ({@code APPROVED}), "Đã hủy" ({@code CANCELLED}). Mỗi tab kèm số đếm dạng {@code (n)}; không
 * còn checkbox trạng thái.
 */
@DisplayName("TC-16: dem du 7 nhom trang thai")
class StatusCountsTest extends BaseE2ETest {

    /** Tên truy cập của tab: {@code "<nhãn> (12)"} hoặc {@code "<nhãn> (1.2k)"}. */
    private static final Pattern TAB_NAME = Pattern.compile("^(.+) \\((\\d+(\\.\\d+)?k?)\\)$");

    /** Tổng số ca trên dòng phân trang ("Hiển thị 1–20 trên 37 ca chụp"). */
    private static final Pattern TOTAL = Pattern.compile("trên (\\d+) ca chụp$");

    private Locator tabs() {
        return page.getByRole(AriaRole.TABLIST).getByRole(AriaRole.TAB);
    }

    /** Số đếm trên tab; seed demo nhỏ nên số luôn ở dạng nguyên, không có "k". */
    private int tabCount(String label) {
        Matcher m = TAB_NAME.matcher(Worklist.tab(page, label).innerText().trim());
        assertTrue(m.matches(), "tab \"" + label + "\" phai co dang \"<nhan> (n)\"");
        return Integer.parseInt(m.group(2));
    }

    private int paginationTotal() {
        Locator line = page.getByText(Pattern.compile("^Hiển thị \\d+–\\d+ trên \\d+ ca chụp$"));
        if (line.count() == 0) {
            return 0;
        }
        Matcher m = TOTAL.matcher(line.innerText());
        assertTrue(m.find(), "phan trang phai hien tong so ca chup");
        return Integer.parseInt(m.group(1));
    }

    @Test
    @DisplayName("thanh trang thai co dung 5 tab theo thu tu, moi tab co so dem (n), khong con checkbox")
    void statusBarHasFiveTabsInOrder() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertThat(tabs()).hasCount(5);
        List<String> labels = new ArrayList<>();
        for (String name : tabs().allInnerTexts()) {
            Matcher m = TAB_NAME.matcher(name.trim());
            assertTrue(m.matches(), "tab phai co dang \"<nhan> (n)\", dang nhan duoc: " + name);
            labels.add(m.group(1));
        }
        assertEquals(Worklist.TABS, labels);
        // Bộ lọc trạng thái dạng checkbox (6 trạng thái + "Tất cả") đã bị bỏ hẳn.
        assertThat(page.getByRole(AriaRole.TABLIST).getByRole(AriaRole.CHECKBOX)).hasCount(0);
        for (String label : List.of("Chưa đọc", "Đang đọc", "Đọc xong", "Tất cả")) {
            assertThat(page.getByRole(AriaRole.CHECKBOX,
                    new com.microsoft.playwright.Page.GetByRoleOptions()
                            .setName(Pattern.compile("^" + label + "\\s*\\(")))).hasCount(0);
        }
        shot("tc16-thanh-5-tab");
    }

    @Test
    @DisplayName("so tren tab \"Tất cả\" bang tong 4 tab trang thai")
    void allTabEqualsSumOfStatusTabs() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        // Bộ đếm nạp bằng một lời gọi API riêng (`useStatusCounts`) -> chờ tới khi khác 0.
        assertThat(Worklist.tab(page, "Tất cả")).hasText(Pattern.compile("\\([1-9]\\d*\\)$"));
        int sum = 0;
        for (String label : Worklist.TAB_STATUSES.keySet()) {
            sum += tabCount(label);
        }
        assertEquals(tabCount("Tất cả"), sum,
                "Tất cả phai bang Chờ chụp / Chờ đọc + Đang duyệt + Duyệt xong + Đã hủy");
    }

    @Test
    @DisplayName("so tren moi tab bang tong so ca cua bang khi mo tab do (khong loc them)")
    void tabCountMatchesListTotal() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertThat(Worklist.tab(page, "Tất cả")).hasText(Pattern.compile("\\([1-9]\\d*\\)$"));
        for (String label : Worklist.TABS) {
            Worklist.openTab(page, label);
            page.waitForTimeout(300);
            assertEquals(tabCount(label), paginationTotal(),
                    "so tren tab \"" + label + "\" phai bang tong so ca trong bang");
        }
    }

    @Test
    @DisplayName("TC-16: trang thai CANCELLED co du lieu that -> dem du 7/7 nhom")
    void cancelledStatusHasRealSeedData() {
        // Trước 2026-11-26, `mock/seed.ts` không có ca CANCELLED nào (lỗi DATA-01), nên bộ lọc
        // "Đã hủy" luôn rỗng và TC-16 chỉ kiểm được 6/7 nhóm. Nay seed đã có ca id=12.
        Worklist.login(page, Accounts.TECHNICIAN.username());
        // Bộ đếm nạp bằng một lời gọi API riêng (`useStatusCounts`) nên phải chờ — đọc innerText
        // một lần là test giòn, dễ đỏ oan.
        assertThat(Worklist.tab(page, "Đã hủy")).hasText(Pattern.compile("^Đã hủy \\([1-9]\\d*\\)$"));
        shot("tc16-da-huy-co-du-lieu");
    }

    @Test
    @DisplayName("TC-16: tab \"Đã hủy\" ra dung hang, ca da huy van tra cuu duoc")
    void cancelledFilterReturnsRows() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertTrue(Worklist.selectRowWithStatus(page, "Đã hủy"), "khong co ca CANCELLED trong seed");
        // Ca đã hủy KHÔNG được biến mất khỏi giao diện (`doc/12` TC-16).
        assertThat(Worklist.rows(page)).not().hasCount(0);
        assertTrue(Worklist.rowStatuses(page).stream().allMatch("Đã hủy"::equals),
                "tab Đã hủy chi duoc chua ca Đã hủy");
        shot("tc16-loc-da-huy");
    }
}
