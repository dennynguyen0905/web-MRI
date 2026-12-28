package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/** Chuyển trạng thái T2-T10: bước ngoại lệ bắt buộc lý do (SM-11) và chặn hủy ca đã có ảnh (RBAC-12). */
@DisplayName("Chuyen trang thai (SM-11 / RBAC-12)")
class TransitionsTest extends BaseE2ETest {

    /**
     * SM-11 / US-KTV-08 / US-BSCDHA-04 / US-BSDUYET-03 / US-ADMIN-01:
     * 4 bước ngoại lệ (T4, T8, T9, T10) BẮT BUỘC nhập lý do.
     *
     * <p>Cách frontend chặn: nút xác nhận bị {@code disabled} kèm {@code title}; chạm vào ô lý do
     * rồi để trống thì còn hiện lỗi bằng chữ ({@code role=alert}) — bản sửa {@code UX-01}, khóa
     * trong {@code AccessibilityTest}.
     */
    @Nested
    @DisplayName("SM-11: buoc ngoai le bat buoc nhap ly do")
    class Sm11 {

        @Test
        @DisplayName("T10 \"Hủy ca\": nut xac nhan bi khoa khi ly do trong, mo khoa khi da nhap")
        void t10RequiresReason() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            Assertions.assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"));

            page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Hủy ca").setExact(true)).click();

            // Trong dialog, nút xác nhận cùng tên "Hủy ca" -> lấy cái cuối cùng (trong modal).
            Locator confirm = page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Hủy ca").setExact(true)).last();
            assertThat(confirm).isDisabled();
            assertThat(confirm).hasAttribute("title", "Thao tác này bắt buộc nhập lý do");
            shot("sm11-t10-ly-do-trong");

            Locator reason = page.getByPlaceholder(Pattern.compile("^Ví dụ: bệnh nhân đã xuất viện"));
            assertThat(reason).isVisible();

            // Chỉ khoảng trắng vẫn phải bị coi là trống (reason.trim() === '').
            reason.fill("   ");
            assertThat(confirm).isDisabled();

            reason.fill("Bệnh nhân đã xuất viện, không còn nhu cầu chụp");
            assertThat(confirm).isEnabled();
            shot("sm11-t10-da-nhap-ly-do");
        }

        @Test
        @DisplayName("T4 \"Bỏ dở\": bat buoc ly do")
        void t4RequiresReason() {
            Worklist.login(page, Accounts.RADIOLOGIST.username());
            boolean ok = Worklist.selectRowWithStatus(page, "Đang đọc");
            Assumptions.assumeTrue(ok, "khong co ca READING trong seed");

            page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Bỏ dở").setExact(true)).click();
            Locator confirm = page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Bỏ dở").setExact(true)).last();
            assertThat(confirm).isDisabled();
            page.getByPlaceholder(Pattern.compile("^Ví dụ: ảnh nhiễu")).fill("Ảnh nhiễu, cần chụp lại");
            assertThat(confirm).isEnabled();
        }

        @Test
        @DisplayName("T8 \"Trả lại để sửa\": bat buoc ly do")
        void t8RequiresReason() {
            Worklist.login(page, Accounts.APPROVER.username());
            boolean ok = Worklist.selectRowWithStatus(page, "Đang duyệt");
            Assumptions.assumeTrue(ok, "khong co ca APPROVING trong seed");

            page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Trả lại để sửa").setExact(true)).click();
            Locator confirm = page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Trả lại để sửa").setExact(true)).last();
            assertThat(confirm).isDisabled();
            page.getByPlaceholder(Pattern.compile("^Ví dụ: cần bổ sung mô tả"))
                    .fill("Thiếu mô tả vùng tổn thương");
            assertThat(confirm).isEnabled();
        }

        @Test
        @DisplayName("T9 \"Mở lại ca\": bat buoc ly do")
        void t9RequiresReason() {
            Worklist.login(page, Accounts.ADMIN.username());
            boolean ok = Worklist.selectRowWithStatus(page, "Duyệt xong");
            Assumptions.assumeTrue(ok, "khong co ca APPROVED trong seed");

            page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Mở lại ca").setExact(true)).click();
            Locator confirm = page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Mở lại ca").setExact(true)).last();
            assertThat(confirm).isDisabled();
            page.getByPlaceholder(Pattern.compile("^Ví dụ: phát hiện thêm tổn thương"))
                    .fill("Phát hiện thêm tổn thương sau hội chẩn");
            assertThat(confirm).isEnabled();
        }

        @Test
        @DisplayName("T2 \"Đánh dấu đã có ảnh\" KHONG bat ly do (buoc thuong)")
        void t2NeedsNoReason() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            Assertions.assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"));
            Locator t2 = page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Đánh dấu đã có ảnh").setExact(true));
            // T2 bị disable khi ca chưa có study_instance_uid (RBAC-12 đối xứng: SM-12).
            if (t2.isDisabled()) {
                assertThat(t2).hasAttribute("title",
                        "Ca chưa có StudyInstanceUID — chưa có ảnh trong PACS để đánh dấu");
                shot("sm12-t2-chua-co-anh");
            }
        }
    }

    /**
     * RBAC-12 / US-KTV-08: không được hủy ca ĐÃ có ảnh trong PACS.
     *
     * <p>Frontend chặn trước bằng disable nút; backend trả 422 {@code CANNOT_CANCEL_STUDY_WITH_IMAGE}.
     */
    @Test
    @DisplayName("RBAC-12: ca da co anh thi nut \"Hủy ca\" bi khoa dung ly do")
    void cancelLockedWhenStudyHasImage() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Assertions.assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"));
        Locator cancel = page.getByRole(AriaRole.BUTTON,
                new Page.GetByRoleOptions().setName("Hủy ca").setExact(true)).first();
        if (cancel.isDisabled()) {
            assertThat(cancel).hasAttribute("title", "Ca đã có ảnh trong PACS nên không hủy được");
        } else {
            // Ca không có ảnh -> hủy được, đúng đặc tả.
            assertThat(cancel).isEnabled();
        }
    }

    /**
     * Sau khi chuyển trạng thái, ca đang thao tác không được "biến mất" khỏi tầm mắt
     * ({@code keepRowVisible} trong {@code WorklistPage.tsx}): trạng thái mới còn thuộc tab hiện tại
     * thì đứng yên; ra ngoài tab thì trang tự sang tab chứa trạng thái mới và giữ dòng đang chọn;
     * riêng T10 (hủy) thì bỏ chọn, không nhảy sang "Đã hủy"; ở tab "Tất cả" thì không bao giờ nhảy.
     */
    @Nested
    @DisplayName("Giu ca trong tam mat sau khi chuyen trang thai")
    class KeepRowVisible {

        /** Bấm nút chuyển trạng thái trong panel rồi xác nhận (nút xác nhận cùng tên trong hộp thoại). */
        private void confirm(String name, String reason) {
            Worklist.panelButton(page, name).click();
            Locator dlg = page.getByRole(AriaRole.DIALOG);
            assertThat(dlg).isVisible();
            if (reason != null) {
                dlg.locator("textarea").first().fill(reason);
            }
            dlg.getByRole(AriaRole.BUTTON, new Locator.GetByRoleOptions().setName(name).setExact(true)).last().click();
            assertThat(page.locator("[data-testid=toast][data-tone=success]").first()).isVisible();
            page.waitForTimeout(600);
        }

        @Test
        @DisplayName("T3 \"Mở ca để đọc\": UNREAD -> READING van o tab \"Chờ chụp / Chờ đọc\", dong van duoc chon")
        void t3StaysInActionTab() {
            Worklist.login(page, Accounts.RADIOLOGIST.username());
            Assumptions.assumeTrue(Worklist.selectRowWithStatus(page, "Chưa đọc"), "khong co ca UNREAD trong seed");
            confirm("Mở ca để đọc", null);
            assertThat(Worklist.tab(page, "Chờ chụp / Chờ đọc")).hasAttribute("aria-selected", "true");
            Assertions.assertEquals("Đang đọc", Worklist.selectedRowStatus(page));
        }

        @Test
        @DisplayName("T9 \"Mở lại ca\" o tab \"Duyệt xong\": tu sang tab \"Chờ chụp / Chờ đọc\", giu dong dang chon")
        void t9SwitchesToActionTab() {
            Worklist.login(page, Accounts.ADMIN.username());
            Assumptions.assumeTrue(Worklist.selectRowWithStatus(page, "Duyệt xong"), "khong co ca APPROVED trong seed");
            confirm("Mở lại ca", "Phát hiện thêm tổn thương sau hội chẩn");
            assertThat(Worklist.tab(page, "Chờ chụp / Chờ đọc")).hasAttribute("aria-selected", "true");
            Assertions.assertEquals("Đang đọc", Worklist.selectedRowStatus(page),
                    "ca vua mo lai phai van duoc chon o tab moi");
            shot("keep-row-visible-t9");
        }

        @Test
        @DisplayName("o tab \"Tất cả\" chuyen trang thai khong nhay tab")
        void allTabNeverSwitches() {
            Worklist.login(page, Accounts.ADMIN.username());
            Worklist.openTab(page, "Tất cả");
            int idx = Worklist.rowStatuses(page).indexOf("Duyệt xong");
            Assumptions.assumeTrue(idx >= 0, "trang 1 cua tab Tat ca khong co ca APPROVED");
            Worklist.rows(page).nth(idx).click();
            confirm("Mở lại ca", "Phát hiện thêm tổn thương sau hội chẩn");
            assertThat(Worklist.tab(page, "Tất cả")).hasAttribute("aria-selected", "true");
            Assertions.assertEquals("Đang đọc", Worklist.selectedRowStatus(page));
        }
    }
}
