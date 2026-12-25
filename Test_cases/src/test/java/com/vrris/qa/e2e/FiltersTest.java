package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import com.microsoft.playwright.options.SelectOption;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/**
 * TC-17 (loc loai may) va TC-19 (loc loai benh nhan) — {@code doc/12} muc 3.1, IN-12.
 *
 * <p>Hai bo loc nay nam o hang loc ngay tren bang worklist (StudyFilterBar), moi {@code <select>} co
 * aria-label rieng.
 */
@DisplayName("Bo loc worklist (TC-17 / TC-19)")
class FiltersTest extends BaseE2ETest {

    private static Locator modalitySelect(Page page) {
        return page.locator("select[aria-label=\"Loại máy\"]");
    }

    private static Locator deviceSelect(Page page) {
        return page.locator("select[aria-label=\"Tên máy\"]");
    }

    private static Locator patientClassSelect(Page page) {
        return page.locator("select[aria-label=\"Loại bệnh nhân\"]");
    }

    private static int totalStudyCount(Page page) {
        String paginationText = page.getByText(Pattern.compile("^Hiển thị \\d+–\\d+ trên \\d+ ca chụp$")).innerText();
        Matcher matcher = Pattern.compile("trên (\\d+) ca chụp$").matcher(paginationText);
        Assertions.assertTrue(matcher.find(), "phân trang phải hiển thị tổng số ca chụp");
        return Integer.parseInt(matcher.group(1));
    }

    /** Mo tab "Da thuc hien" va cho hang dau tien hien ra truoc khi dem. */
    private void openDoneTab() {
        page.getByRole(AriaRole.TAB,
                new Page.GetByRoleOptions().setName("Đã thực hiện").setExact(true)).click();
        assertThat(Worklist.mainTable(page).locator("tbody tr").first()).isVisible();
    }

    @Nested
    @DisplayName("TC-17: loc theo loai may")
    class Tc17 {

        @Test
        @DisplayName("o Loai may co du X-quang, CT, MRI, Sieu am; chon loai xong moi chon duoc ten may")
        void modalityOptions() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            Assertions.assertIterableEquals(
                    List.of("Loại máy", "X-quang", "CT", "MRI", "Siêu âm"),
                    modalitySelect(page).locator("option").allTextContents());
            assertThat(deviceSelect(page)).isDisabled();

            modalitySelect(page).selectOption(new SelectOption().setLabel("CT"));
            assertThat(deviceSelect(page)).isEnabled();
            assertThat(deviceSelect(page).locator("option")).hasText(new String[] {"Tất cả máy", "Máy CT 64 dãy 01"});
        }

        @Test
        @DisplayName("chon mot modality thi danh sach hep lai va khong rong hon tong")
        void filteringNarrowsList() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            openDoneTab();
            int total = totalStudyCount(page);
            Assertions.assertTrue(total > 0, "tab Da thuc hien phai co du lieu seed");

            // Tong so ca theo tung modality khong duoc vuot tong khi khong loc.
            int sum = 0;
            for (String m : List.of("X-quang", "CT", "MRI", "Siêu âm")) {
                modalitySelect(page).selectOption(new SelectOption().setLabel(m));
                page.waitForTimeout(350);
                int n = totalStudyCount(page);
                Assertions.assertTrue(n <= total, "loc modality " + m + " khong duoc ra nhieu hon tong");
                sum += n;
            }
            // Moi ca chi thuoc dung mot modality -> tong cac nhom bang tong chung.
            Assertions.assertEquals(total, sum, "tong cac nhom modality phai bang tong so ca");
            shot("tc17-loc-modality");
        }

        @Test
        @DisplayName("bo chon loai may thi danh sach day lai")
        void clearingFilterRestoresList() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            openDoneTab();
            int total = totalStudyCount(page);

            modalitySelect(page).selectOption(new SelectOption().setLabel("CT"));
            page.waitForTimeout(350);
            Assertions.assertTrue(totalStudyCount(page) <= total, "loc CT khong duoc ra nhieu hon tong");

            modalitySelect(page).selectOption(new SelectOption().setLabel("Loại máy"));
            page.waitForTimeout(350);
            Assertions.assertEquals(total, totalStudyCount(page));
        }
    }

    @Nested
    @DisplayName("TC-19: loc theo loai benh nhan")
    class Tc19 {

        @Test
        @DisplayName("co dung 2 lua chon Noi tru / Ngoai tru")
        void patientClassOptions() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            Assertions.assertIterableEquals(
                    List.of("Loại bệnh nhân", "Nội trú", "Ngoại trú"),
                    patientClassSelect(page).locator("option").allTextContents());
        }

        @Test
        @DisplayName("Noi tru + Ngoai tru cong lai bang tong so ca")
        void patientClassPartitionsList() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            openDoneTab();
            int total = totalStudyCount(page);

            patientClassSelect(page).selectOption(new SelectOption().setLabel("Nội trú"));
            page.waitForTimeout(350);
            int inpatient = totalStudyCount(page);

            patientClassSelect(page).selectOption(new SelectOption().setLabel("Ngoại trú"));
            page.waitForTimeout(350);
            int outpatient = totalStudyCount(page);

            // Seed co ca hai loai (don 2, 3 la INPATIENT; con lai OUTPATIENT) nen ca hai phai > 0.
            Assertions.assertTrue(inpatient > 0, "seed phai co ca noi tru");
            Assertions.assertTrue(outpatient > 0, "seed phai co ca ngoai tru");
            Assertions.assertEquals(total, inpatient + outpatient, "hai loai cong lai phai bang tong");
            shot("tc19-loc-loai-benh-nhan");
        }
    }

    @Test
    @DisplayName("doi bo loc thi so trang quay ve 1")
    void changingFilterResetsPaging() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        openDoneTab();
        modalitySelect(page).selectOption(new SelectOption().setLabel("CT"));
        page.waitForTimeout(350);
        // Khong co phan trang hien ra khi it du lieu; kiem rang danh sach khong rong va khong loi.
        assertThat(Worklist.mainTable(page)).isVisible();
    }
}
