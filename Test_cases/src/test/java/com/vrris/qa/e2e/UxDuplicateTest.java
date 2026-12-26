package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import com.microsoft.playwright.options.SelectOption;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/**
 * Nhóm kiểm thử "kiểu người dùng" — thao tác như KTV tiếp nhận bệnh nhân thật, tìm lỗi nghiệp vụ
 * mà test đơn vị không bao giờ bắt được. Phiên thăm dò 2026-11-27.
 *
 * <p>Liên quan {@code doc/13} US-KTV-01 (tạo bệnh nhân) và US-KTV-02 (tìm bệnh nhân để TRÁNH TẠO
 * TRÙNG).
 *
 * <p><b>Cập nhật 2026-12-03:</b> hộp thoại đã bỏ ô tick "Thêm mới bệnh nhân", thay bằng nút
 * "Tìm bệnh nhân đã có"; nút "Tạo mới" không còn bị khóa khi thiếu trường.
 */
class UxDuplicateTest extends BaseE2ETest {

    private Locator openAdd() {
        page.getByTitle("Thêm bệnh nhân").click();
        assertThat(page.getByText("THÊM CA CHỤP", new Page.GetByTextOptions().setExact(true))).isVisible();
        return page.getByRole(AriaRole.DIALOG);
    }

    /** Chuyển hộp thoại sang chế độ tìm hồ sơ cũ (trước đây là bỏ tick ô "Thêm mới bệnh nhân"). */
    private void switchToSearch(Locator dlg) {
        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tìm bệnh nhân đã có")).click();
    }

    private void fillOrder(Locator dlg) {
        dlg.getByRole(AriaRole.BUTTON, new Locator.GetByRoleOptions().setName("Đổi")).click();
        dlg.getByLabel("Khoa chỉ định *").selectOption(new SelectOption().setIndex(1));
        dlg.getByLabel("Bác sĩ chỉ định *").fill("BS. Kiem Thu");
        dlg.getByLabel("Dịch vụ chụp *").selectOption(new SelectOption().setIndex(1));
    }

    private void search(Locator dlg, String term) {
        dlg.getByPlaceholder("Nhập mã bệnh nhân, họ tên hoặc mã BHXH").fill(term);
        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tìm kiếm").setExact(true)).click();
    }

    @Nested
    @DisplayName("Trung ho so benh nhan")
    class DuplicatePatient {

        @Test
        @DisplayName("DUP-01 [LOI CON MO]: tao duoc ho so trung nguoi ma khong canh bao")
        void duplicatePersonCreatedWithoutWarning() {
            // Cùng họ tên + ngày sinh + giới tính với BN2608516, khác mã, BHXH khác (BHXH bắt buộc từ 2026-12-23).
            // Backend chặn trùng `patient_code`, trùng `social_insurance_no`, và nghi trùng người khi trùng CẢ
            // số điện thoại + họ tên + ngày sinh (`PatientDuplicateSupport`); test này không nhập số điện thoại
            // nên lọt. Test này GHI NHẬN hành vi hiện tại; khi backend thêm luật cảnh báo theo họ tên +
            // ngày sinh thì test sẽ đỏ và phải cập nhật — đó là chủ ý.
            Worklist.login(page, Accounts.TECHNICIAN.username());
            Locator dlg = openAdd();
            dlg.getByLabel("Họ tên *").fill("Phạm Thị Thu Hà");
            dlg.getByLabel("Ngày sinh", new Locator.GetByLabelOptions().setExact(true)).fill("1990-11-20");
            dlg.getByLabel("Giới tính").selectOption(new SelectOption().setLabel("Nữ"));
            dlg.getByLabel("Mã BHXH").fill("HT4019900000001");
            fillOrder(dlg);
            dlg.getByRole(AriaRole.BUTTON,
                    new Locator.GetByRoleOptions().setName("Tạo mới").setExact(true)).click();
            assertThat(page.getByRole(AriaRole.DIALOG)).hasCount(0);
        }

        @Test
        @DisplayName("DUP-02: tim benh nhan trong hop thoai phai tim duoc theo HO TEN, khong chi theo ma")
        void searchByFullName() {
            // US-KTV-02: "Tìm bệnh nhân để tránh tạo trùng". Trước 2026-11-27 ô này chỉ gửi
            // `patient_code` nên gõ họ tên luôn ra "không tìm thấy" -> KTV buộc phải tạo mới.
            Worklist.login(page, Accounts.TECHNICIAN.username());
            Locator dlg = openAdd();
            switchToSearch(dlg);
            search(dlg, "Phạm Thị Thu Hà");
            assertThat(dlg.getByText("Phạm Thị Thu Hà").first()).isVisible();
        }

        @Test
        @DisplayName("DUP-02: tim duoc theo ma BHXH")
        void searchBySocialInsuranceNo() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            Locator dlg = openAdd();
            switchToSearch(dlg);
            search(dlg, "HT4011213593422");
            assertThat(dlg.getByText("Nguyễn Văn Hùng").first()).isVisible();
        }

        @Test
        @DisplayName("DUP-02: van tim duoc theo ma benh nhan nhu truoc")
        void searchByPatientCode() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            Locator dlg = openAdd();
            switchToSearch(dlg);
            search(dlg, "BN2608436");
            assertThat(dlg.getByText("Nguyễn Văn Hùng").first()).isVisible();
        }

        @Test
        @DisplayName("DUP-02: chon ho so tim duoc thi hien the chi doc, khong phai go lai")
        void pickingSearchResultShowsReadOnlyCard() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            Locator dlg = openAdd();
            switchToSearch(dlg);
            search(dlg, "BN2608436");
            dlg.getByText("Nguyễn Văn Hùng").first().click();
            assertThat(dlg.getByTestId("patient-card")).isVisible();
            assertThat(dlg.getByTestId("patient-card")).containsText("BN2608436");
        }

        /**
         * Từ 2026-12-05 form không cho gõ mã bệnh nhân nữa: hệ thống cấp mã theo thứ tự tiếp nhận
         * trong ngày (`rule.PatientCodeGenerator`), nên DUP với lỗi "trùng mã bệnh nhân" không còn
         * tạo ra được từ giao diện. Test này thay cho test cũ: không có ô nhập mã, và mã hệ thống
         * cấp được nói rõ trong thông báo thành công để người tiếp nhận biết mã vừa tạo.
         */
        @Test
        @DisplayName("ma benh nhan do he thong cap, khong go tay va khong con loi trung ma")
        void patientCodeIsAssignedBySystem() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            Locator dlg = openAdd();
            assertThat(dlg.getByTestId("patient-code-box")).containsText("Tự cấp khi lưu");
            dlg.getByLabel("Họ tên *").fill("Nguoi Moi Tiep Nhan");
            dlg.getByLabel("Điện thoại").fill("0912345678");
            dlg.getByLabel("Giới tính").selectOption(new SelectOption().setLabel("Nam"));
            dlg.getByLabel("Mã BHXH").fill("HT4019900000002");
            fillOrder(dlg);
            dlg.getByRole(AriaRole.BUTTON,
                    new Locator.GetByRoleOptions().setName("Tạo mới").setExact(true)).click();

            assertThat(page.getByTestId("toast").first()).containsText("Đã tạo chỉ định và ca chụp");
            assertThat(page.getByTestId("toast").first())
                    .containsText(Pattern.compile("Mã bệnh nhân hệ thống cấp: BN\\d{9}"));
            assertThat(page.getByRole(AriaRole.DIALOG)).hasCount(0);
        }

        @Test
        @DisplayName("trung ma BHXH: CO bao loi ro rang")
        void duplicateBhxhReportsError() {
            Worklist.login(page, Accounts.TECHNICIAN.username());
            Locator dlg = openAdd();
            dlg.getByLabel("Họ tên *").fill("Nguoi Khac Trung BHXH");
            dlg.getByLabel("Giới tính").selectOption(new SelectOption().setLabel("Nam"));
            dlg.getByLabel("Mã BHXH").fill("HT4011213593422");
            fillOrder(dlg);
            dlg.getByRole(AriaRole.BUTTON,
                    new Locator.GetByRoleOptions().setName("Tạo mới").setExact(true)).click();
            assertThat(dlg.getByText(Pattern.compile("Mã BHXH này đã gắn với một bệnh nhân khác"))).isVisible();
        }
    }

    @Nested
    @DisplayName("A11Y-04: ClinicalModal tu viet overlay rieng")
    class ClinicalModalAccessibility {

        @Test
        @DisplayName("ClinicalModal co role=dialog, aria-modal va nut dong co nhan")
        void hasDialogSemantics() {
            Worklist.login(page, Accounts.CLINICIAN.username());
            assertTrue(Worklist.selectRowWithStatus(page, "Chưa đọc"));
            page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Lâm sàng").setExact(true)).click();

            Locator dlg = page.getByRole(AriaRole.DIALOG);
            assertThat(dlg).isVisible();
            assertThat(dlg).hasAttribute("aria-modal", "true");
            String id = dlg.getAttribute("aria-labelledby");
            assertThat(page.locator("#" + id)).hasText("Thông tin lâm sàng");
            assertThat(dlg.getByRole(AriaRole.BUTTON,
                    new Locator.GetByRoleOptions().setName("Đóng hộp thoại"))).isVisible();
        }

        @Test
        @DisplayName("Esc dong duoc ClinicalModal")
        void escapeClosesDialog() {
            Worklist.login(page, Accounts.CLINICIAN.username());
            assertTrue(Worklist.selectRowWithStatus(page, "Chưa đọc"));
            page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Lâm sàng").setExact(true)).click();
            assertThat(page.getByRole(AriaRole.DIALOG)).isVisible();
            page.keyboard().press("Escape");
            assertThat(page.getByRole(AriaRole.DIALOG)).hasCount(0);
        }
    }
}
