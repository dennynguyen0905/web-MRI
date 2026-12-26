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
 * TC-09 ({@code doc/12} mục 3.1) + {@code doc/02-erd.md} mục 4.2 + {@code 01-scope.md} mục 6
 * bước 10.
 *
 * <p>Yêu cầu: tuổi xấp xỉ có tiền tố {@code ~}, chưa có ngày sinh thì {@code —}, và KHÔNG BAO GIỜ
 * ra "0". Cột "Tuổi" chỉ tồn tại ở tab "Chờ".
 */
@DisplayName("TC-09: cot Tuoi tren worklist")
class AgeDisplayTest extends BaseE2ETest {

    /** Chốt TC-09: mỗi ô Tuổi phải là số, "~" + số, hoặc em dash. */
    private static final Pattern AGE_CELL = Pattern.compile("^(~?\\d+|—)$");

    /** Tooltip giải thích vì sao tuổi chỉ là xấp xỉ ({@code formatAge}). */
    private static final String APPROX_TITLE = "Xấp xỉ vì ngày sinh chỉ có năm hoặc tháng";

    @Test
    @DisplayName("cot \"Tuổi\" ton tai o tab Cho va khong o nao hien dung \"0\"")
    void ageColumnNeverRendersZero() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertThat(Worklist.column(page, "Tuổi")).isVisible();

        // Chờ bảng nạp xong: lúc đầu bảng hiện "Đang tải…" và chưa có hàng nào.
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
            // Chốt TC-09: mỗi ô phải là số, "~" + số, hoặc em dash. Tuyệt đối không phải "0".
            assertNotEquals("0", txt, "o Tuoi hang " + (i + 1) + " khong duoc la \"0\"");
            assertTrue(AGE_CELL.matcher(txt).matches(),
                    "o Tuoi hang " + (i + 1) + " co dang la: " + txt);
        }
        shot("tc09-cot-tuoi");
    }

    @Test
    @DisplayName("tuoi xap xi co tien to ~ va tooltip giai thich (qua panel)")
    void approximateAgeHasTildeAndTooltip() {
        // Cột "Tuổi" chỉ có ở tab "Chờ", nhưng mọi ca SCHEDULED của seed đều thuộc bệnh nhân có
        // dob_precision = DAY. Các bệnh nhân xấp xỉ (BN2608473/BN2608484 = YEAR/MONTH,
        // BN2608618 = YEAR) nằm ở tab "Đã thực hiện". Panel bên phải cũng dùng `formatAge` nên kiểm
        // ở đây là kiểm đúng hàm đó.
        Worklist.login(page, Accounts.TECHNICIAN.username());
        page.getByRole(AriaRole.TAB,
                new Page.GetByRoleOptions().setName("Đã thực hiện").setExact(true)).click();

        // Tìm bệnh nhân BN2608618 (dob_precision = YEAR) bằng ô tìm kiếm trên thanh trên.
        page.getByPlaceholder("Mã bệnh nhân").first().fill("BN2608618");
        page.keyboard().press("Enter");
        assertThat(Worklist.rows(page).first()).isVisible();
        Worklist.rows(page).first().click();

        // Panel hiện Tuổi dạng "~NN" kèm tooltip giải thích vì sao xấp xỉ.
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
        // Không được có tooltip xấp xỉ cho bệnh nhân có ngày sinh đầy đủ.
        assertThat(page.getByTitle(APPROX_TITLE)).hasCount(0);
    }
}
