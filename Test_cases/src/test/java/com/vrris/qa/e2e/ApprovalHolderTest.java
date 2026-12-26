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
 * HOLDER-01 — khóa mềm: chỉ NGƯỜI ĐANG GIỮ CA mới thao tác được trên ca đó.
 *
 * <p><b>Lỗi đã gặp (2026-12-05).</b> Đăng nhập bằng tài khoản BS duyệt, bấm "Duyệt" trên một ca
 * đang duyệt thì hiện:
 * <pre>
 *   Duyệt: không thực hiện được
 *   • Bạn không đủ quyền thực hiện thao tác này.
 *     Chỉ người đã mở duyệt được duyệt ca chụp này.
 * </pre>
 *
 * <p><b>Nguyên nhân.</b> Không phải lỗi của vai trò hay của luật. {@code rule/TransitionPolicy}
 * của backend (và bản sao trong {@code mock/mockClient.ts}) chặn T7/T8 khi người bấm không phải
 * {@code approving_user}, và chặn T4/T5 khi không phải {@code reading_user} — đúng như thiết kế
 * (SM, {@code doc/03-state-machine.md}). Lỗi nằm ở {@code PatientPanel} lúc đó: nó chỉ hỏi VAI TRÒ
 * ({@code can(user, 'report.approve')}) chứ không hỏi AI ĐANG GIỮ CA, nên mọi BS duyệt đều thấy
 * nút "Duyệt" sáng lên trên MỌI ca đang duyệt — kể cả ca do đồng nghiệp khác mở duyệt. Bấm vào
 * thì chắc chắn ăn 403. Nút sáng mà bấm vào chắc chắn hỏng là lỗi của giao diện.
 *
 * <p>Dữ liệu seed có đủ cả hai phía: ca đang duyệt do {@code bsduyet} (id 5) mở, và ca do
 * {@code bsduyet2} (id 7) mở; tương tự với {@code bscdha} / {@code bscdha2} ở trạng thái đang
 * đọc. Nhờ vậy kiểm được cả hai chiều của luật.
 */
@DisplayName("HOLDER-01: chi nguoi dang giu ca moi thao tac duoc")
class ApprovalHolderTest extends BaseE2ETest {

    private static final String DANG_DUYET = "Đang duyệt";
    private static final String DANG_DOC = "Đang đọc";
    private static final String DA_DOC = "Đã đọc";

    /** Nút trong panel bên phải — phải khoanh vùng, xem Javadoc của {@code Worklist.panel}. */
    private Locator button(String name) {
        return Worklist.panelButton(page, name);
    }

    /** Nút cùng tên trong hộp thoại "Báo cáo kết quả" — đường đi thứ hai tới T7/T8. */
    private Locator reportModalButton(String name) {
        return page.getByRole(AriaRole.DIALOG).getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName(name).setExact(true));
    }

    /** Bấm nút chuyển trạng thái rồi xác nhận trong hộp thoại (nút xác nhận cùng tên). */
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

    /** Dòng báo lỗi do {@code WorklistPage} dựng khi một bước chuyển trạng thái bị từ chối. */
    private Locator transitionError() {
        return page.getByText(java.util.regex.Pattern.compile("không thực hiện được"));
    }

    /* =============================================== T7 / T8 — luồng duyệt */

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
            // Ca vừa duyệt xong không còn thuộc tab "Đang duyệt" -> trang tự sang tab "Duyệt xong"
            // và giữ nguyên dòng đang chọn, ca không "biến mất" (`keepRowVisible`).
            assertThat(Worklist.tab(page, "Duyệt xong")).hasAttribute("aria-selected", "true");
            assertEquals("Duyệt xong", Worklist.selectedRowStatus(page),
                    "sau khi duyet, dong vua duyet phai van duoc chon o tab Duyệt xong");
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

    /* ================================================ T4 / T5 — luồng đọc */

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

    /* ======================================================= T6 — mở duyệt */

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

        // READ -> APPROVING vẫn thuộc tab "Đang duyệt" -> không nhảy tab, dòng vẫn được chọn.
        assertThat(Worklist.tab(page, "Đang duyệt")).hasAttribute("aria-selected", "true");
        assertEquals(DANG_DUYET, Worklist.selectedRowStatus(page));

        // Mở duyệt xong thì chính mình là người giữ -> duyệt được ngay.
        assertEquals(Accounts.APPROVER.fullName(), Worklist.panelField(page, DANG_DUYET));
        assertThat(button("Duyệt")).isEnabled();
        shot("holder01-t6-roi-t7");
    }

    /* ============================================ Đường đi thứ hai: ReportModal */

    /**
     * Hộp thoại "Báo cáo kết quả" có nút "Duyệt"/"Trả lại để sửa" riêng, và app tự mở nó sau T6.
     * Đây chính là màn hình người dùng báo lỗi: thông báo nổi lên góc trên bên phải đọc đúng
     * <i>"Duyệt: không thực hiện được — Bạn không đủ quyền thực hiện thao tác này. Chỉ người đã
     * mở duyệt được duyệt ca chụp này."</i> Sửa một mình PatientPanel là chưa đủ.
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
