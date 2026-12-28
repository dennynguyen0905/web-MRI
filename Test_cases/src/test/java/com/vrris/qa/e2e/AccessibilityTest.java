package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/**
 * Khóa lại các bản sửa a11y/UX tìm ra trong đợt QA 2026-11-26.
 * Không có test này thì lần refactor sau rất dễ xóa mất chúng.
 */
@DisplayName("Kha nang truy cap (a11y) va UX")
class AccessibilityTest extends BaseE2ETest {

    /** Đăng nhập KTV, chọn một ca "Chờ thực hiện" rồi mở hộp thoại "Hủy ca". */
    private Locator openCancelDialog() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Assertions.assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"));
        page.getByRole(AriaRole.BUTTON,
                new Page.GetByRoleOptions().setName("Hủy ca").setExact(true)).click();
        return page.getByRole(AriaRole.DIALOG);
    }

    @Nested
    @DisplayName("A11Y-01: hop thoai duoc khai bao dung")
    class A11y01Dialog {

        @Test
        @DisplayName("Modal co role=dialog, aria-modal va duoc dat ten theo tieu de")
        void dialogHasRoleModalAndAccessibleName() {
            Locator dialog = openCancelDialog();
            assertThat(dialog).isVisible();
            assertThat(dialog).hasAttribute("aria-modal", "true");
            // aria-labelledby phải trỏ tới đúng tiêu đề hộp thoại.
            String labelId = dialog.getAttribute("aria-labelledby");
            Assertions.assertNotNull(labelId, "thieu aria-labelledby tren hop thoai");
            Assertions.assertFalse(labelId.isBlank(), "aria-labelledby rong");
            assertThat(page.locator("#" + labelId)).hasText("Hủy ca");
        }

        @Test
        @DisplayName("nut dong hop thoai co nhan doc duoc")
        void closeButtonHasReadableLabel() {
            Locator dialog = openCancelDialog();
            Locator close = dialog.getByRole(AriaRole.BUTTON,
                    new Locator.GetByRoleOptions().setName("Đóng hộp thoại"));
            assertThat(close).isVisible();
            close.click();
            assertThat(page.getByRole(AriaRole.DIALOG)).hasCount(0);
        }

        @Test
        @DisplayName("Esc dong duoc hop thoai")
        void escapeClosesDialog() {
            Locator dialog = openCancelDialog();
            assertThat(dialog).isVisible();
            page.keyboard().press("Escape");
            assertThat(page.getByRole(AriaRole.DIALOG)).hasCount(0);
        }

        @Test
        @DisplayName("Tab khong di ra ngoai hop thoai (bay focus)")
        void tabStaysInsideDialog() {
            Locator dialog = openCancelDialog();
            assertThat(dialog).isVisible();
            for (int i = 0; i < 12; i++) {
                page.keyboard().press("Tab");
                Object inside = dialog.evaluate("d => d.contains(document.activeElement)");
                Assertions.assertEquals(Boolean.TRUE, inside,
                        "sau " + (i + 1) + " lan Tab, focus phai con trong hop thoai");
            }
        }
    }

    @Nested
    @DisplayName("A11Y-03: trang thai chon khong chi bang mau")
    class A11y03Selection {

        @Test
        @DisplayName("5 tab co role=tab, dung mot tab aria-selected=true, bam tab khac thi doi theo")
        void tabsExposeAriaSelected() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            Locator action = Worklist.tab(page, "Chờ chụp / Chờ đọc");
            Locator review = Worklist.tab(page, "Đang duyệt");
            assertThat(page.getByRole(AriaRole.TABLIST,
                    new Page.GetByRoleOptions().setName("Chế độ xem worklist"))).isVisible();
            assertThat(action).hasAttribute("aria-selected", "true");
            assertThat(review).hasAttribute("aria-selected", "false");
            assertThat(page.getByRole(AriaRole.TAB, new Page.GetByRoleOptions().setSelected(true))).hasCount(1);

            review.click();
            assertThat(review).hasAttribute("aria-selected", "true");
            assertThat(action).hasAttribute("aria-selected", "false");
            assertThat(page.getByRole(AriaRole.TAB, new Page.GetByRoleOptions().setSelected(true))).hasCount(1);
        }

        @Test
        @DisplayName("phim mui ten / Home / End chuyen tab, focus di theo tab duoc chon")
        void arrowKeysMoveBetweenTabs() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            Locator action = Worklist.tab(page, "Chờ chụp / Chờ đọc");
            action.focus();

            page.keyboard().press("ArrowRight");
            assertThat(Worklist.tab(page, "Đang duyệt")).hasAttribute("aria-selected", "true");
            assertThat(Worklist.tab(page, "Đang duyệt")).isFocused();

            page.keyboard().press("ArrowLeft");
            page.keyboard().press("ArrowLeft");
            assertThat(Worklist.tab(page, "Tất cả")).hasAttribute("aria-selected", "true");

            page.keyboard().press("End");
            assertThat(Worklist.tab(page, "Đã hủy")).hasAttribute("aria-selected", "true");
            assertThat(Worklist.tab(page, "Đã hủy")).isFocused();

            page.keyboard().press("Home");
            assertThat(Worklist.tab(page, "Tất cả")).hasAttribute("aria-selected", "true");
            // Roving tabindex: chỉ tab đang chọn nằm trong thứ tự Tab của bàn phím.
            assertThat(Worklist.tab(page, "Tất cả")).hasAttribute("tabindex", "0");
            assertThat(action).hasAttribute("tabindex", "-1");
        }

        @Test
        @DisplayName("hang dang chon co aria-selected")
        void selectedRowExposesAriaSelected() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            Assertions.assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"));
            assertThat(page.getByRole(AriaRole.ROW,
                    new Page.GetByRoleOptions().setSelected(true))).hasCount(1);
        }
    }

    @Nested
    @DisplayName("UX-01: bat buoc ly do co thong bao loi doc duoc")
    class Ux01ReasonRequired {

        @Test
        @DisplayName("bo trong o ly do roi roi khoi o -> hien loi dang chu, khong chi tooltip")
        void emptyReasonShowsTextError() {
            Locator dialog = openCancelDialog();
            Locator reason = dialog.getByPlaceholder(Pattern.compile("^Ví dụ: bệnh nhân đã xuất viện"));

            // Lúc mới mở: chưa chạm vào ô thì chưa báo lỗi, chỉ hiện gợi ý.
            assertThat(dialog.getByText("Thao tác này bắt buộc nhập lý do.")).hasCount(0);
            assertThat(reason).hasAttribute("aria-describedby", "transition-reason-hint");

            // Chạm vào rồi để trống -> lỗi hiện ra dạng CHỮ, có role=alert.
            reason.click();
            dialog.getByRole(AriaRole.BUTTON,
                    new Locator.GetByRoleOptions().setName("Hủy bỏ").setExact(true)).focus();
            Locator err = dialog.getByRole(AriaRole.ALERT);
            assertThat(err).isVisible();
            assertThat(err).hasText("Thao tác này bắt buộc nhập lý do.");
            assertThat(reason).hasAttribute("aria-invalid", "true");
            assertThat(reason).hasAttribute("aria-describedby", "transition-reason-error");

            // Nhập lý do -> lỗi mất, quay về gợi ý.
            reason.fill("Bệnh nhân đã xuất viện");
            assertThat(dialog.getByRole(AriaRole.ALERT)).hasCount(0);
            assertThat(reason).hasAttribute("aria-describedby", "transition-reason-hint");
        }
    }

    @Nested
    @DisplayName("L1: form chan ngay sinh o tuong lai")
    class L1FutureDateOfBirth {

        @Test
        @DisplayName("o ngay sinh cua modal tao ca co thuoc tinh max = hom nay")
        void dateOfBirthHasMaxToday() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            page.getByTitle("Thêm bệnh nhân").click();
            Locator dob = page.getByRole(AriaRole.DIALOG)
                    .getByLabel("Ngày sinh", new Locator.GetByLabelOptions().setExact(true));
            String max = dob.getAttribute("max");
            Assertions.assertNotNull(max, "thieu thuoc tinh max -> loi L1 tro lai");
            Assertions.assertFalse(max.isBlank(), "thieu thuoc tinh max -> loi L1 tro lai");
            // max phải là hôm nay dạng YYYY-MM-DD
            Assertions.assertTrue(max.matches("\\d{4}-\\d{2}-\\d{2}"),
                    "max phai dang YYYY-MM-DD, nhan duoc: " + max);
            String expected = LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE);
            Assertions.assertEquals(expected, max);
        }
    }
}
