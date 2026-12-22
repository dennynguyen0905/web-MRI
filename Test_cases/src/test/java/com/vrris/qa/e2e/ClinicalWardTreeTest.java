package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Cay khoa lam sang o thanh ben trai worklist: Cap cuu, Noi tong hop, Ngoai tong hop mo ra
 * Buong -> Giuong (doc/17), giong Khoa Chan doan hinh anh mo ra Nhom may -> May chup.
 *
 * <p>Tich khoa / buong / giuong thi worklist chi con ca do khoa do chi dinh hoac cua benh nhan dang
 * nam o buong / giuong do; cac lua chon gop bang OR.
 */
@DisplayName("Cay khoa lam sang (Cap cuu / Noi / Ngoai)")
class ClinicalWardTreeTest extends BaseE2ETest {

    private static int totalStudyCount(Page page) {
        String text = page.getByText(Pattern.compile("^Hiển thị \\d+–\\d+ trên \\d+ ca chụp$")).innerText();
        Matcher m = Pattern.compile("trên (\\d+) ca chụp$").matcher(text);
        Assertions.assertTrue(m.find(), "phân trang phải hiển thị tổng số ca chụp");
        return Integer.parseInt(m.group(1));
    }

    private static Locator wardCheckbox(Page page, String code) {
        return page.locator("[data-ward=\"" + code + "\"] input[type=checkbox]").first();
    }

    private static Locator roomCheckbox(Page page, String code) {
        return page.locator("[data-room=\"" + code + "\"] input[type=checkbox]").first();
    }

    private void openDoneTab() {
        page.getByRole(AriaRole.TAB,
                new Page.GetByRoleOptions().setName("Đã thực hiện").setExact(true)).click();
        assertThat(Worklist.mainTable(page).locator("tbody tr").first()).isVisible();
    }

    /** Cho bang cap nhat xong (mock server tre ~120 ms moi loi goi). */
    private int settledCount() {
        page.waitForTimeout(600);
        return totalStudyCount(page);
    }

    @Test
    @DisplayName("ba khoa lam sang mo ra duoc danh sach buong, buong mo ra giuong")
    void wardsExpandToRoomsAndBeds() {
        Worklist.login(page, Accounts.RADIOLOGIST.username());
        for (String ward : new String[] {"Cấp cứu", "Nội tổng hợp", "Ngoại tổng hợp"}) {
            page.getByLabel("Mở khoa " + ward).click();
            assertThat(page.getByLabel("Thu gọn khoa " + ward)).isVisible();
        }
        assertThat(page.getByText("Buồng 101", new Page.GetByTextOptions().setExact(true))).isVisible();
        assertThat(page.getByText("Buồng 201", new Page.GetByTextOptions().setExact(true))).isVisible();
        assertThat(page.getByText("Buồng 301", new Page.GetByTextOptions().setExact(true))).isVisible();

        page.getByLabel("Mở buồng 204").click();
        assertThat(page.getByText("Giường 204.1", new Page.GetByTextOptions().setExact(true))).isVisible();
        assertThat(page.getByText("Giường 204.4", new Page.GetByTextOptions().setExact(true))).isVisible();
        shot("ward-tree-mo-buong-giuong");
    }

    @Test
    @DisplayName("tich khoa Cap cuu thi chi con ca do Cap cuu chi dinh; them buong 204 thi so ca tang (OR)")
    void tickingWardAndRoomFiltersWorklist() {
        Worklist.login(page, Accounts.RADIOLOGIST.username());
        openDoneTab();
        int total = settledCount();

        // So ca ghi canh khoa (GET /wards, cung bo loc voi bang) phai bang tong cua bang sau khi tich khoa.
        String badge = page.locator("[data-ward=\"CC\"] [title$=\"ca chụp của khoa Cấp cứu\"]").first().innerText().trim();
        wardCheckbox(page, "CC").check();
        int capCuu = settledCount();
        Assertions.assertTrue(capCuu > 0 && capCuu < total, "lọc khoa Cấp cứu phải hẹp hơn tổng và không rỗng");
        Assertions.assertEquals(Integer.parseInt(badge), capCuu, "số ca cạnh khoa phải khớp tổng của bảng khi tích khoa");

        page.getByLabel("Mở khoa Nội tổng hợp").click();
        roomCheckbox(page, "204").check();
        int withRoom = settledCount();
        Assertions.assertTrue(withRoom > capCuu, "thêm buồng 204 phải gộp thêm ca (OR), không làm rỗng danh sách");
        shot("ward-tree-loc-khoa-buong");
    }

    @Test
    @DisplayName("tich ca buong thi giuong ben duoi tu tich va bi khoa; nut Xoa bo loc bo chon")
    void roomCoversBedsAndResetClears() {
        Worklist.login(page, Accounts.RADIOLOGIST.username());
        openDoneTab();
        int total = settledCount();

        page.getByLabel("Mở khoa Nội tổng hợp").click();
        page.getByLabel("Mở buồng 204").click();
        assertThat(page.getByText("Giường 204.1", new Page.GetByTextOptions().setExact(true))).isVisible();
        roomCheckbox(page, "204").check();
        Locator bed = page.locator("[data-bed=\"204.1\"] input[type=checkbox]");
        assertThat(bed).isChecked();
        assertThat(bed).isDisabled();
        Assertions.assertTrue(settledCount() < total, "lọc buồng 204 phải hẹp hơn tổng");

        page.getByTitle("Xóa bộ lọc").click();
        assertThat(roomCheckbox(page, "204")).not().isChecked();
    }
}
