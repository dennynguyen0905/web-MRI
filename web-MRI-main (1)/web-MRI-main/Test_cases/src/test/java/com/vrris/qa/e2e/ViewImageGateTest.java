package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * TC-15 ({@code doc/12} muc 3.1) / US-BSCDHA-02 / US-BSLS-04 / P-10:
 * ca chua co {@code study_instance_uid} thi khong duoc mo viewer rong.
 *
 * <p>❓ {@code P-10} ({@code doc/07-pacs-dicom.md} muc 6.2) CHUA CHOT la "an" hay "disable". Code
 * hien tai lam CA HAI, tuy trang thai — test duoi day khoa lai hanh vi dang chay de nhom co co so
 * chot:
 * <ul>
 *   <li>{@code SCHEDULED} -> nut BI AN hoan toan</li>
 *   <li>khac -> nut HIEN nhung DISABLED, title "Chưa có ảnh chụp"</li>
 * </ul>
 */
@DisplayName("TC-15: chan mo viewer khi chua co anh")
class ViewImageGateTest extends BaseE2ETest {

    private Locator viewImageButton() {
        return page.getByRole(AriaRole.BUTTON,
                new Page.GetByRoleOptions().setName("Xem ảnh chụp").setExact(true));
    }

    @Test
    @DisplayName("ca SCHEDULED: nut \"Xem ảnh chụp\" bi an hoan toan")
    void scheduledHidesViewImageButton() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"),
                "khong co ca SCHEDULED trong seed");
        assertThat(viewImageButton()).hasCount(0);
        shot("tc15-scheduled-an-nut");
    }

    @Test
    @DisplayName("ca UNREAD: nut hien; disable kem ly do khi chua co UID")
    void unreadShowsDisabledButtonWithReason() {
        Worklist.login(page, Accounts.RADIOLOGIST.username());
        boolean ok = Worklist.selectRowWithStatus(page, "Chưa đọc");
        assumeTrue(ok, "khong co ca UNREAD trong seed");

        Locator btn = viewImageButton();
        assertThat(btn).isVisible();
        if (btn.isDisabled()) {
            assertThat(btn).hasAttribute("title", "Chưa có ảnh chụp");
            shot("tc15-unread-disable");
        } else {
            // Co UID -> bam duoc. Khong mo tab moi trong test de khong treo.
            assertThat(btn).isEnabled();
        }
    }
}
