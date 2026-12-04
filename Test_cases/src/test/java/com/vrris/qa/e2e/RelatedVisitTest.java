package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;

import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** IN-08: bang "phieu lien quan" co cot Ma LSVV (gom theo dot kham, xu ly o frontend). */
@DisplayName("Phieu lien quan: cot ma LSVV")
class RelatedVisitTest extends BaseE2ETest {

    @Test
    @DisplayName("chon mot ca thi bang phieu lien quan co cot Ma LSVV va hien du lieu")
    void relatedTableShowsVisitCodeColumn() {
        Worklist.login(page, Accounts.CLINICIAN.username());
        Worklist.rows(page).first().click();

        assertThat(page.locator("[data-testid=related-visit-code]").first()).isVisible();
        assertThat(page.getByRole(com.microsoft.playwright.options.AriaRole.COLUMNHEADER,
                new com.microsoft.playwright.Page.GetByRoleOptions().setName("Mã LSVV").setExact(true)).last())
                .isVisible();
        shot("phieu-lien-quan-lsvv");
    }
}
