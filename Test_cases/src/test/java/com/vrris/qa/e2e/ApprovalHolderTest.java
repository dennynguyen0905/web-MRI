package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/**
 * HOLDER-01 — khoa mem: chi NGUOI DANG GIU CA moi thao tac duoc tren ca do.
 *
 * <p><b>Loi da gap (2026-12-05).</b> Dang nhap bang tai khoan BS duyet, bam "Duyệt" tren mot ca
 * dang duyet thi hien:
 * <pre>
 *   Duyệt: không thực hiện được
 *   • Bạn không đủ quyền thực hiện thao tác này.
 *     Chỉ người đã mở duyệt được duyệt ca chụp này.
 * </pre>
 *
 * <p><b>Nguyen nhan.</b> Khong phai loi cua vai tro hay cua luat. {@code rule/TransitionPolicy}
 * cua backend (va ban sao trong {@code mock/mockClient.ts}) chan T7/T8 khi nguoi bam khong phai
 * {@code approving_user}, va chan T4/T5 khi khong phai {@code reading_user} — dung nhu thiet ke
 * (SM, {@code doc/03-state-machine.md}). Loi nam o {@code PatientPanel}: no chi hoi VAI TRO
 * ({@code can(user, 'report.approve')}) chu khong hoi AI DANG GIU CA, nen moi BS duyet deu thay
 * nut "Duyệt" sang len tren MOI ca dang duyet — ke ca ca do dong nghiep khac mo duyet. Bam vao
 * thi chac chan an 403. Nut sang ma bam vao chac chan hong la loi cua giao dien.
 *
 * <p>Du lieu seed co du ca hai phia: ca dang duyet do {@code bsduyet} (id 5) mo, va ca do
 * {@code bsduyet2} (id 7) mo; tuong tu voi {@code bscdha} / {@code bscdha2} o trang thai dang
 * doc. Nho vay kiem duoc ca hai chieu cua luat.
 */
@DisplayName("HOLDER-01: chi nguoi dang giu ca moi thao tac duoc")
class ApprovalHolderTest extends BaseE2ETest {

    private static final String DANG_DUYET = "Đang duyệt";
    private static final String DANG_DOC = "Đang đọc";
    private static final String DA_DOC = "Đã đọc";

    /** Nut trong panel ben phai — phai khoanh vung, xem Javadoc cua {@code Worklist.panel}. */
    private Locator button(String name) {
        return Worklist.panelButton(page, name);
    }

    /** Nut cung ten trong hop thoai "Báo cáo kết quả" — duong di thu hai toi T7/T8. */
    private Locator reportModalButton(String name) {
        return page.getByRole(AriaRole.DIALOG).getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName(name).setExact(true));
    }

    /** Bam nut chuyen trang thai roi xac nhan trong hop thoai (nut xac nhan cung ten). */
    private void confirmTransition(String name, String reason) {
        button(name).click();
        Locator dlg = page.getByRole(AriaRole.DIALOG);
        assertThat(dlg).isVisible();
        if (reason != null) {
            Locator box = dlg.locator("textarea").first();
            if (box.count() > 0) {
                box.fill(reason);
            }
        }
        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName(name).setExact(true)).last().click();
        page.waitForTimeout(1200);
    }

    /** Dong bao loi do {@code WorklistPage} dung khi mot buoc chuyen trang thai bi tu choi. */
    private Locator transitionError() {
        return page.getByText(java.util.regex.Pattern.compile("không thực hiện được"));
    }

    /* =============================================== T7 / T8 — luong duyet */

    @Nested
    @DisplayName("Ca do BS duyet KHAC mo duyet")
    class HeldByAnotherApprover {

        @Test
        @DisplayName("nut \"Duyệt\" bi khoa va noi ro ai dang mo duyet")
        void approveButtonLockedAndExplained() {
            Worklist.login(page, Accounts.APPROVER.username());
            Assumptions.assumeTrue(
                    Worklist.selectRowByHolder(page, DANG_DUYET, DANG_DUYET,
                            Accounts.APPROVER.fullName(), false),
                    "seed phai co it nhat mot ca dang duyet do BS duyet KHAC mo");

            Locator approve = button("Duyệt");
            assertThat(approve).isVisible();
            assertThat(approve).isDisabled();

            String why = approve.getAttribute("title");
            assertNotNull(why, "nut bi khoa phai co title giai thich");
            assertTrue(why.contains(Accounts.APPROVER_2.fullName()),
                    "title phai neu ten nguoi dang giu ca, dang la: " + why);
            assertTrue(why.contains("chỉ người đã mở duyệt"),
                    "title phai noi ro luat, dang la: " + why);
            shot("holder01-duyet-bi-khoa");
        }

        @Test
        @DisplayName("nut \"Trả lại để sửa\" cung bi khoa (T8 cung luat voi T7)")
        void returnForRevisionAlsoLocked() {
            Worklist.login(page, Accounts.APPROVER.username());
            Assumptions.assumeTrue(
                    Worklist.selectRowByHolder(page, DANG_DUYET, DANG_DUYET,
                            Accounts.APPROVER.fullName(), false),
                    "seed phai co it nhat mot ca dang duyet do BS duyet KHAC mo");

            Locator back = button("Trả lại để sửa");
            assertThat(back).isVisible();
            assertThat(back).isDisabled();
            assertTrue(back.getAttribute("title").contains(Accounts.APPROVER_2.fullName()));
        }

        @Test
        @DisplayName("panel hien ten nguoi dang mo duyet, khong bat ro chuot moi biet")
        void panelNamesTheHolder() {
            Worklist.login(page, Accounts.APPROVER.username());
            Assumptions.assumeTrue(
                    Worklist.selectRowByHolder(page, DANG_DUYET, DANG_DUYET,
                            Accounts.APPROVER.fullName(), false),
                    "seed phai co it nhat mot ca dang duyet do BS duyet KHAC mo");

            assertEquals(Accounts.APPROVER_2.fullName(), Worklist.panelField(page, DANG_DUYET));
            assertNotNull(Worklist.panelField(page, DA_DOC), "panel cung phai cho biet ai da doc ca");
        }
    }

    @Nested
    @DisplayName("Ca do CHINH minh mo duyet")
    class HeldBySelf {

        @Test
        @DisplayName("nut \"Duyệt\" bam duoc va duyet xong that")
        void ownerCanApprove() {
            Worklist.login(page, Accounts.APPROVER.username());
            Assumptions.assumeTrue(
                    Worklist.selectRowByHolder(page, DANG_DUYET, DANG_DUYET,
                            Accounts.APPROVER.fullName(), true),
                    "seed phai co it nhat mot ca dang duyet do CHINH bsduyet mo");

            Locator approve = button("Duyệt");
            assertThat(approve).isEnabled();
            assertNull(approve.getAttribute("title"), "nut bam duoc thi khong can title giai thich");

            confirmTransition("Duyệt", null);
            assertEquals(0, transitionError().count(),
                    "nguoi da mo duyet phai duyet duoc, khong duoc bao loi");
            shot("holder01-duyet-thanh-cong");
        }

        @Test
        @DisplayName("BS duyet thu hai cung duyet duoc ca cua chinh ho")
        void secondApproverCanApproveOwnStudy() {
            Worklist.login(page, Accounts.APPROVER_2.username());
            Assumptions.assumeTrue(
                    Worklist.selectRowByHolder(page, DANG_DUYET, DANG_DUYET,
                            Accounts.APPROVER_2.fullName(), true),
                    "seed phai co it nhat mot ca dang duyet do CHINH bsduyet2 mo");

            assertThat(button("Duyệt")).isEnabled();
            confirmTransition("Duyệt", null);
            assertEquals(0, transitionError().count());
        }
    }

    /* ================================================ T4 / T5 — luong doc */

    @Nested
    @DisplayName("Luong doc cung mot luat khoa mem")
    class ReadingHolder {

        @Test
        @DisplayName("ca do BS CDHA khac dang doc: \"Chốt đọc\" va \"Bỏ dở\" deu bi khoa")
        void readingHeldByAnotherRadiologistIsLocked() {
            Worklist.login(page, Accounts.RADIOLOGIST.username());
            Assumptions.assumeTrue(
                    Worklist.selectRowByHolder(page, DANG_DOC, DANG_DOC,
                            Accounts.RADIOLOGIST.fullName(), false),
                    "seed phai co it nhat mot ca dang doc do BS CDHA KHAC giu");

            assertThat(button("Chốt đọc")).isDisabled();
            Locator abandon = button("Bỏ dở");
            assertThat(abandon).isDisabled();
            assertTrue(abandon.getAttribute("title").contains(Accounts.RADIOLOGIST_2.fullName()),
                    "title phai neu ten nguoi dang doc");
            shot("holder01-dang-doc-bi-khoa");
        }

        @Test
        @DisplayName("ca do chinh minh dang doc: \"Bỏ dở\" bam duoc")
        void ownReadingCanBeAbandoned() {
            Worklist.login(page, Accounts.RADIOLOGIST.username());
            Assumptions.assumeTrue(
                    Worklist.selectRowByHolder(page, DANG_DOC, DANG_DOC,
                            Accounts.RADIOLOGIST.fullName(), true),
                    "seed phai co it nhat mot ca dang doc do CHINH bscdha giu");

            assertThat(button("Bỏ dở")).isEnabled();
        }
    }

    /* ======================================================= T6 — mo duyet */

    @Test
    @DisplayName("T6: BS duyet mo duyet duoc ca da doc xong (khong phai minh doc)")
    void approverCanOpenApprovalOnReadStudy() {
        Worklist.login(page, Accounts.APPROVER.username());
        Assumptions.assumeTrue(Worklist.selectRowWithStatus(page, "Đọc xong"),
                "seed phai co it nhat mot ca Đọc xong");

        Locator open = button("Mở ca để duyệt");
        assertThat(open).isVisible();
        assertThat(open).isEnabled();
        confirmTransition("Mở ca để duyệt", null);
        assertEquals(0, transitionError().count());

        // Mo duyet xong thi chinh minh la nguoi giu -> duyet duoc ngay.
        assertEquals(Accounts.APPROVER.fullName(), Worklist.panelField(page, DANG_DUYET));
        assertThat(button("Duyệt")).isEnabled();
        shot("holder01-t6-roi-t7");
    }

    /* ============================================ Duong di thu hai: ReportModal */

    /**
     * Hop thoai "Báo cáo kết quả" co nut "Duyệt"/"Trả lại để sửa" rieng, va app tu mo no sau T6.
     * Day chinh la man hinh nguoi dung bao loi: thong bao noi len goc tren ben phai doc dung
     * <i>"Duyệt: không thực hiện được — Bạn không đủ quyền thực hiện thao tác này. Chỉ người đã
     * mở duyệt được duyệt ca chụp này."</i> Sua mot minh PatientPanel la chua du.
     */
    @Nested
    @DisplayName("Hop thoai \"Báo cáo kết quả\" cung phai theo luat")
    class ReportModalPath {

        private void openReport() {
            Worklist.panelButton(page, "Báo cáo").click();
            assertThat(page.getByRole(AriaRole.DIALOG)).isVisible();
            page.waitForTimeout(400);
        }

        @Test
        @DisplayName("ca cua nguoi khac: \"Duyệt\" trong hop thoai cung bi khoa")
        void approveLockedInReportModal() {
            Worklist.login(page, Accounts.APPROVER.username());
            Assumptions.assumeTrue(
                    Worklist.selectRowByHolder(page, DANG_DUYET, DANG_DUYET,
                            Accounts.APPROVER.fullName(), false),
                    "seed phai co it nhat mot ca dang duyet do BS duyet KHAC mo");
            openReport();

            Locator approve = reportModalButton("Duyệt");
            assertThat(approve).isVisible();
            assertThat(approve).isDisabled();
            assertTrue(approve.getAttribute("title").contains(Accounts.APPROVER_2.fullName()),
                    "title phai neu ten nguoi dang giu ca");
            assertThat(reportModalButton("Trả lại để sửa")).isDisabled();
            shot("holder01-reportmodal-bi-khoa");
        }

        @Test
        @DisplayName("ca cua chinh minh: \"Duyệt\" trong hop thoai van bam duoc va duyet xong")
        void approveWorksInReportModalForHolder() {
            Worklist.login(page, Accounts.APPROVER.username());
            Assumptions.assumeTrue(
                    Worklist.selectRowByHolder(page, DANG_DUYET, DANG_DUYET,
                            Accounts.APPROVER.fullName(), true),
                    "seed phai co it nhat mot ca dang duyet do CHINH bsduyet mo");
            openReport();

            Locator approve = reportModalButton("Duyệt");
            assertThat(approve).isEnabled();
            approve.click();
            page.waitForTimeout(1500);
            assertEquals(0, transitionError().count(), "nguoi da mo duyet phai duyet duoc");
            assertThat(page.getByTestId("toast").filter(
                    new Locator.FilterOptions().setHasText("thành công"))).isVisible();
        }
    }
}
