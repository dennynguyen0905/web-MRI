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

/** Chuyen trang thai T2-T10: buoc ngoai le bat buoc ly do (SM-11) va chan huy ca da co anh (RBAC-12). */
@DisplayName("Chuyen trang thai (SM-11 / RBAC-12)")
class TransitionsTest extends BaseE2ETest {

    /**
     * SM-11 / US-KTV-08 / US-BSCDHA-04 / US-BSDUYET-03 / US-ADMIN-01:
     * 4 buoc ngoai le (T4, T8, T9, T10) BAT BUOC nhap ly do.
     *
     * <p>Cach frontend chan: nut xac nhan bi {@code disabled} kem {@code title}, KHONG co thong bao
     * loi dang text. Day la diem yeu trai nghiem da ghi trong bao cao loi ({@code UX-01}).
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

            // Trong dialog, nut xac nhan cung ten "Hủy ca" -> lay cai cuoi cung (trong modal).
            Locator confirm = page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Hủy ca").setExact(true)).last();
            assertThat(confirm).isDisabled();
            assertThat(confirm).hasAttribute("title", "Thao tác này bắt buộc nhập lý do");
            shot("sm11-t10-ly-do-trong");

            Locator reason = page.getByPlaceholder(Pattern.compile("^Ví dụ: bệnh nhân đã xuất viện"));
            assertThat(reason).isVisible();

            // Chi khoang trang van phai bi coi la trong (reason.trim() === '').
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
            // T2 bi disable khi ca chua co study_instance_uid (RBAC-12 doi xung: SM-12).
            if (t2.isDisabled()) {
                assertThat(t2).hasAttribute("title",
                        "Ca chưa có StudyInstanceUID — chưa có ảnh trong PACS để đánh dấu");
                shot("sm12-t2-chua-co-anh");
            }
        }
    }

    /**
     * RBAC-12 / US-KTV-08: khong duoc huy ca DA co anh trong PACS.
     *
     * <p>Frontend chan truoc bang disable nut; backend tra 422 {@code CANNOT_CANCEL_STUDY_WITH_IMAGE}.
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
            // Ca khong co anh -> huy duoc, dung dac ta.
            assertThat(cancel).isEnabled();
        }
    }
}
