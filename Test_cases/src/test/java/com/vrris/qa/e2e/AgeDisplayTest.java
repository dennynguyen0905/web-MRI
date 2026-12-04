package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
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
 * TC-09 ({@code doc/12} muc 3.1) + {@code doc/02-erd.md} muc 4.2 + {@code 01-scope.md} muc 6
 * buoc 10.
 *
 * <p>Yeu cau: tuoi xap xi co tien to {@code ~}, chua co ngay sinh thi {@code —}, va KHONG BAO GIO
 * ra "0". Cot "Tuổi" chi ton tai o tab "Chờ".
 */
@DisplayName("TC-09: cot Tuoi tren worklist")
class AgeDisplayTest extends BaseE2ETest {

    /** Chot TC-09: moi o Tuoi phai la so, "~" + so, hoac em dash. */
    private static final Pattern AGE_CELL = Pattern.compile("^(~?\\d+|—)$");

    /** Tooltip giai thich vi sao tuoi chi la xap xi ({@code formatAge}). */
    private static final String APPROX_TITLE = "Xấp xỉ vì ngày sinh chỉ có năm hoặc tháng";

    @Test
    @DisplayName("cot \"Tuổi\" ton tai o tab Cho va khong o nao hien dung \"0\"")
    void ageColumnNeverRendersZero() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertThat(Worklist.column(page, "Tuổi")).isVisible();

        // Cho bang nap xong: luc dau bang hien "Đang tải…" va chua co hang nao.
        assertThat(Worklist.rows(page).first()).isVisible();

        Object rawIndex = Worklist.mainTable(page).locator("thead th").evaluateAll(
                "ths => ths.findIndex(th => th.textContent?.trim() === 'Tuổi')");
        int colIndex = ((Number) rawIndex).intValue();
        assertTrue(colIndex > 0, "khong tim thay cot \"Tuổi\" trong bang chinh");

        Locator cells =
                Worklist.mainTable(page).locator("tbody tr td:nth-child(" + (colIndex + 1) + ")");
        int n = cells.count();
        assertTrue(n > 0, "bang chinh khong co hang nao de kiem cot Tuoi");

        for (int i = 0; i < n; i++) {
            String txt = cells.nth(i).innerText().trim();
            // Chot TC-09: moi o phai la so, "~" + so, hoac em dash. Tuyet doi khong phai "0".
            assertNotEquals("0", txt, "o Tuoi hang " + (i + 1) + " khong duoc la \"0\"");
            assertTrue(AGE_CELL.matcher(txt).matches(),
                    "o Tuoi hang " + (i + 1) + " co dang la: " + txt);
        }
        shot("tc09-cot-tuoi");
    }

    @Test
    @DisplayName("tuoi xap xi co tien to ~ va tooltip giai thich (qua panel)")
    void approximateAgeHasTildeAndTooltip() {
        // Cot "Tuổi" chi co o tab "Chờ", nhung 3 ca SCHEDULED cua seed deu thuoc benh nhan co ngay
        // sinh DAY. Cac benh nhan xap xi (BN2608473/BN2608484 = YEAR/MONTH, BN2608618 = YEAR) nam o
        // tab "Đã thực hiện". Panel ben phai cung dung `formatAge` nen kiem o day la kiem dung
        // ham do.
        Worklist.login(page, Accounts.TECHNICIAN.username());
        page.getByRole(AriaRole.TAB,
                new Page.GetByRoleOptions().setName("Đã thực hiện").setExact(true)).click();

        // Tim benh nhan BN2608618 (dob_precision = YEAR) bang o tim kiem tren thanh tren.
        page.getByPlaceholder("Mã bệnh nhân").first().fill("BN2608618");
        page.keyboard().press("Enter");
        assertThat(Worklist.rows(page).first()).isVisible();
        Worklist.rows(page).first().click();

        // Panel hien Tuoi dang "~NN" kem tooltip giai thich vi sao xap xi.
        Locator approx = page.getByTitle(APPROX_TITLE).first();
        assertThat(approx).isVisible();
        assertTrue(Pattern.compile("^~\\d+$").matcher(approx.innerText().trim()).matches(),
                "tuoi xap xi phai co dang \"~NN\", dang nhan duoc: " + approx.innerText().trim());
        shot("tc09-tuoi-xap-xi-panel");
    }

    @Test
    @DisplayName("benh nhan ngay sinh du (DAY) khong co tien to ~")
    void fullDobHasNoTildePrefix() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        page.getByRole(AriaRole.TAB,
                new Page.GetByRoleOptions().setName("Đã thực hiện").setExact(true)).click();
        page.getByPlaceholder("Mã bệnh nhân").first().fill("BN2608436");
        page.keyboard().press("Enter");
        assertThat(Worklist.rows(page).first()).isVisible();
        Worklist.rows(page).first().click();
        // Khong duoc co tooltip xap xi cho benh nhan co ngay sinh day du.
        assertThat(page.getByTitle(APPROX_TITLE)).hasCount(0);
    }
}
