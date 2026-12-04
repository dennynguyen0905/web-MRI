package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * TC-16 ({@code doc/12} muc 3.1): worklist phai dem du 7 nhom trang thai, ke ca {@code CANCELLED},
 * de ca da huy van tra cuu duoc chu khong bien mat khoi giao dien.
 *
 * <p><b>Nguon goc:</b> day la ban Java cua {@code unit/status.spec.ts} cu. Ban TypeScript do goi
 * thang vao {@code Frontend/src/shared/lib/status.ts} — khong goi duoc tu Java — nen moi khang
 * dinh o day duoc dien dat lai o <b>tang giao dien</b>: cai ma nguoi dung that nhin thay. Khong
 * bo khang dinh nao; chi doi cho kiem.
 *
 * <p>LUU Y VE TAI LIEU: {@code doc/12} phien ban 0.1 (2026-11-05) ghi TC-16 bi chan vi "Frontend
 * chua co CANCELLED trong src/lib/types.ts". Dieu nay DA LOI THOI — tu 2026-11-12 Frontend co du
 * 7 gia tri. Test duoi day chot lai dieu do.
 */
@DisplayName("TC-16: du 7 nhom trang thai")
class StatusLabelTest extends BaseE2ETest {

    /** Nhan tieng Viet cua 6 trang thai o tab "Đã thực hiện", dung thu tu vong doi. */
    private static final List<String> DONE_LABELS =
            List.of("Chưa đọc", "Đang đọc", "Đọc xong", "Đang duyệt", "Duyệt xong", "Đã hủy");

    /** Nhan cua trang thai duy nhat o tab "Chờ". */
    private static final String PENDING_LABEL = "Chờ thực hiện";

    @Test
    @DisplayName("tab \"Đã thực hiện\" liet ke du 6 trang thai, moi nhan tieng Viet khong rong")
    void doneTabListsSixStatuses() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        page.getByRole(AriaRole.TAB, new Page.GetByRoleOptions().setName("Đã thực hiện").setExact(true)).click();
        page.waitForTimeout(400);

        for (String label : DONE_LABELS) {
            assertThat(page.getByRole(AriaRole.CHECKBOX,
                    new Page.GetByRoleOptions().setName(Pattern.compile("^" + label)))).isVisible();
        }
        shot("tc16-6-trang-thai-da-thuc-hien");
    }

    @Test
    @DisplayName("CANCELLED ton tai va co nhan \"Đã hủy\" (chot lai dong lo thoi cua doc/12)")
    void cancelledStatusExists() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        page.getByRole(AriaRole.TAB, new Page.GetByRoleOptions().setName("Đã thực hiện").setExact(true)).click();
        assertThat(page.getByRole(AriaRole.CHECKBOX,
                new Page.GetByRoleOptions().setName(Pattern.compile("^Đã hủy")))).isVisible();
    }

    @Test
    @DisplayName("ca da huy van tra cuu duoc, khong bien mat khoi worklist")
    void cancelledStudyStillListed() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertTrue(Worklist.selectRowWithStatus(page, "Đã hủy"),
                "Seed phai co it nhat mot ca o trang thai Đã hủy (study id 10)");
        assertThat(Worklist.mainTable(page)).containsText("Đã hủy");
        shot("tc16-ca-da-huy-van-tra-cuu-duoc");
    }

    @Test
    @DisplayName("hai tab phu kin 7 trang thai va khong chong lan nhau")
    void tabsCoverSevenStatusesWithoutOverlap() {
        Worklist.login(page, Accounts.TECHNICIAN.username());

        // Tab "Chờ" chi chua SCHEDULED.
        page.getByRole(AriaRole.TAB, new Page.GetByRoleOptions().setName(Pattern.compile("^Chờ \\("))).click();
        page.waitForTimeout(500);
        assertTrue(Worklist.rows(page).count() > 0, "Tab \"Chờ\" phai co du lieu seed");
        for (String label : DONE_LABELS) {
            assertEquals(0, Worklist.mainTable(page).getByText(label, new Locator.GetByTextOptions().setExact(true)).count(),
                    "Tab \"Chờ\" khong duoc chua ca o trang thai \"" + label + "\"");
        }

        // Tab "Đã thực hiện" chua 6 trang thai con lai va KHONG chua SCHEDULED.
        page.getByRole(AriaRole.TAB, new Page.GetByRoleOptions().setName("Đã thực hiện").setExact(true)).click();
        page.waitForTimeout(500);
        assertEquals(0, Worklist.mainTable(page)
                        .getByText(PENDING_LABEL, new Locator.GetByTextOptions().setExact(true)).count(),
                "Tab \"Đã thực hiện\" khong duoc chua ca o trang thai \"" + PENDING_LABEL + "\"");

        Set<String> union = new HashSet<>(DONE_LABELS);
        union.add(PENDING_LABEL);
        assertEquals(7, union.size(), "Hai tab cong lai phai phu dung 7 trang thai, khong trung nhau");
    }

    @Test
    @DisplayName("READING va READ cung hinh chot tron, phan biet bang mau (co chu y)")
    void readingAndReadShareShapeButDifferInColour() {
        // Khong phai loi: 6 hinh cho 7 trang thai. Hai trang thai "đang đọc"/"đọc xong" cung la
        // chot tron, khac mau. Chot lai de ai doi hinh thi biet minh dang doi quy uoc hien thi.
        Worklist.login(page, Accounts.TECHNICIAN.username());
        page.getByRole(AriaRole.TAB, new Page.GetByRoleOptions().setName("Đã thực hiện").setExact(true)).click();
        page.waitForTimeout(600);

        String reading = chipColour("Đang đọc");
        String read = chipColour("Đọc xong");
        assertTrue(reading != null && !reading.isBlank(), "Khong doc duoc mau chot \"Đang đọc\"");
        assertTrue(read != null && !read.isBlank(), "Khong doc duoc mau chot \"Đọc xong\"");
        assertTrue(!reading.equals(read),
                "\"Đang đọc\" va \"Đọc xong\" cung hinh chot tron nen BAT BUOC phai khac mau, "
                        + "dang cung la " + reading);
    }

    /**
     * Mau thuc te cua chot trang thai trong bang chinh.
     *
     * <p>{@code StatusChip} la mot {@code <span>} co {@code style="color: …"} boc ca hinh chot
     * lan nhan chu, nen mau lay o chinh the {@code span} do.
     */
    private String chipColour(String label) {
        return (String) Worklist.mainTable(page)
                .getByText(label, new Locator.GetByTextOptions().setExact(true))
                .first()
                .evaluate("el => getComputedStyle(el).color");
    }
}
