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
 * Nhom kiem thu "kieu nguoi dung" — thao tac nhu KTV tiep nhan benh nhan that, tim loi nghiep vu
 * ma test don vi khong bao gio bat duoc. Phien tham do 2026-11-27.
 *
 * <p>Lien quan {@code doc/13} US-KTV-01 (tao benh nhan) va US-KTV-02 (tim benh nhan de TRANH TAO
 * TRUNG).
 *
 * <p><b>Cap nhat 2026-12-03:</b> hop thoai da bo o tick "Thêm mới bệnh nhân", thay bang nut
 * "Tìm bệnh nhân đã có"; nut "Tạo mới" khong con bi khoa khi thieu truong.
 */
class UxDuplicateTest extends BaseE2ETest {

    private Locator openAdd() {
        page.getByTitle("Thêm bệnh nhân").click();
        assertThat(page.getByText("THÊM CA CHỤP", new Page.GetByTextOptions().setExact(true))).isVisible();
        return page.getByRole(AriaRole.DIALOG);
    }

    /** Chuyen hop thoai sang che do tim ho so cu (truoc day la bo tick o "Thêm mới bệnh nhân"). */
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
            // Cung ho ten + ngay sinh + gioi tinh voi BN2608516, khac ma, BHXH khac (BHXH bat buoc tu 2026-12-23).
            // Backend chi chan trung `patient_code` va trung `social_insurance_no`
            // (`PatientServiceImpl.create` + `rejectSuspectedDuplicateBhxh`), khong co luat nao
            // cho "cung ten + cung ngay sinh". Test nay GHI NHAN hanh vi hien tai; khi backend
            // them luat canh bao thi test se do va phai cap nhat — do la chu y.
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
            // US-KTV-02: "Tim benh nhan de tranh tao trung". Truoc 2026-11-27 o nay chi gui
            // `patient_code` nen go ho ten luon ra "khong tim thay" -> KTV buoc phai tao moi.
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
         * Tu 2026-12-05 form khong cho go ma benh nhan nua: he thong cap ma theo thu tu tiep nhan
         * trong ngay (`rule.PatientCodeGenerator`), nen DUP voi loi "trung ma benh nhan" khong con
         * tao ra duoc tu giao dien. Test nay thay cho test cu: khong co o nhap ma, va ma he thong
         * cap duoc noi ro trong thong bao thanh cong de nguoi tiep nhan biet ma vua tao.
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
