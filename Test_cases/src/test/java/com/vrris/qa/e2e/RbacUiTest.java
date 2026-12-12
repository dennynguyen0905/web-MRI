package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/**
 * MA TRAN QUYEN O TANG GIAO DIEN — 5 vai tro x 7 trang thai.
 *
 * <p>Day la vung rui ro cao nhat cua frontend va truoc test nay phu 0%: backend co
 * RBAC-01..15 chan rat chac, nhung khong backend nao kiem duoc "PatientPanel co dung nut
 * khong". Loi "hien nut khong duoc phep" chi lo ra o day.
 *
 * <p>Dac ta: {@code doc/06b-ui-permission-spec.md} muc 2 + bang PERMISSIONS trong
 * {@code Frontend/src/shared/lib/auth.ts}. Lien quan RBAC-03/04/05/06 ({@code doc/06} muc 8).
 *
 * <p>Bang quyen (auth.ts): ADMIN khong co report.write/report.approve (D15);
 * RADIOLOGIST chi report.write; APPROVER co report.approve + study.reopen;
 * TECHNICIAN co study.markReceived + study.cancel; CLINICIAN khong co buoc chuyen nao.
 *
 * <p>Ban TypeScript cu sinh 35 test bang hai vong lap long nhau tren hang so {@code EXPECTED}.
 * Ban Java viet thang 35 phuong phap: moi test can mot {@code BrowserContext} rieng (xem
 * {@code BaseE2ETest#openContext()}), nen khong the gom vao mot {@code @TestFactory} dung chung
 * mot {@code page} — dang nhap lan hai tren cung mot phien se khong tim ra duoc form dang nhap.
 */
@DisplayName("Ma tran quyen o tang giao dien")
class RbacUiTest extends BaseE2ETest {

    /**
     * Mot o cua ma tran {@code EXPECTED}: dang nhap, chon mot hang dung trang thai, roi doi chieu
     * danh sach nut chuyen trang thai dang hien.
     *
     * <p>Khong co ca nao o trang thai can kiem trong seed thi bo qua test (tuong duong
     * {@code test.skip(!found, ...)} ban TypeScript), khong bao do.
     */
    private void expectOnlyButtons(String statusLabel, String username, String... expected) {
        Worklist.login(page, username);
        boolean found = Worklist.selectRowWithStatus(page, statusLabel);
        Assumptions.assumeTrue(found, "khong co ca nao o trang thai \"" + statusLabel + "\" trong seed");
        List<String> want = Arrays.stream(expected).sorted().toList();
        Assertions.assertEquals(want, Worklist.visibleTransitionButtons(page));
    }

    @Nested
    @DisplayName("Trang thai \"Chờ thực hiện\"")
    class ChoThucHien {

        private static final String STATUS = "Chờ thực hiện";

        /**
         * ADMIN khong con nut "Đánh dấu đã có ảnh" (T2).
         *
         * Tu commit 8ffb947 (2026-12-11) quyen {@code study.markReceived} da bi go khoi ADMIN:
         * "ADMIN chi quan tri va xu ly ngoai le: khong nhap du lieu nghiep vu" (nguyen tac D15).
         * Con "Hủy ca" (T10) la xu ly ngoai le nen ADMIN van giu.
         */
        @Test
        @DisplayName("ADMIN (admin) chi thay: Hủy ca")
        void admin() {
            expectOnlyButtons(STATUS, Accounts.ADMIN.username(), "Hủy ca");
        }

        @Test
        @DisplayName("TECHNICIAN (ktv) chi thay: Hủy ca + Đánh dấu đã có ảnh")
        void ktv() {
            expectOnlyButtons(STATUS, Accounts.TECHNICIAN.username(), "Hủy ca", "Đánh dấu đã có ảnh");
        }

        @Test
        @DisplayName("CLINICIAN (bslamsang) chi thay: (khong nut nao)")
        void bslamsang() {
            expectOnlyButtons(STATUS, Accounts.CLINICIAN.username());
        }

        @Test
        @DisplayName("RADIOLOGIST (bscdha) chi thay: (khong nut nao)")
        void bscdha() {
            expectOnlyButtons(STATUS, Accounts.RADIOLOGIST.username());
        }

        @Test
        @DisplayName("APPROVER (bsduyet) chi thay: (khong nut nao)")
        void bsduyet() {
            expectOnlyButtons(STATUS, Accounts.APPROVER.username());
        }
    }

    @Nested
    @DisplayName("Trang thai \"Chưa đọc\"")
    class ChuaDoc {

        private static final String STATUS = "Chưa đọc";

        @Test
        @DisplayName("ADMIN (admin) chi thay: (khong nut nao)")
        void admin() {
            expectOnlyButtons(STATUS, Accounts.ADMIN.username());
        }

        @Test
        @DisplayName("TECHNICIAN (ktv) chi thay: (khong nut nao)")
        void ktv() {
            expectOnlyButtons(STATUS, Accounts.TECHNICIAN.username());
        }

        @Test
        @DisplayName("CLINICIAN (bslamsang) chi thay: (khong nut nao)")
        void bslamsang() {
            expectOnlyButtons(STATUS, Accounts.CLINICIAN.username());
        }

        @Test
        @DisplayName("RADIOLOGIST (bscdha) chi thay: Mở ca để đọc")
        void bscdha() {
            expectOnlyButtons(STATUS, Accounts.RADIOLOGIST.username(), "Mở ca để đọc");
        }

        @Test
        @DisplayName("APPROVER (bsduyet) chi thay: (khong nut nao)")
        void bsduyet() {
            expectOnlyButtons(STATUS, Accounts.APPROVER.username());
        }
    }

    @Nested
    @DisplayName("Trang thai \"Đang đọc\"")
    class DangDoc {

        private static final String STATUS = "Đang đọc";

        @Test
        @DisplayName("ADMIN (admin) chi thay: Giải phóng khóa")
        void admin() {
            expectOnlyButtons(STATUS, Accounts.ADMIN.username(), "Giải phóng khóa");
        }

        @Test
        @DisplayName("TECHNICIAN (ktv) chi thay: (khong nut nao)")
        void ktv() {
            expectOnlyButtons(STATUS, Accounts.TECHNICIAN.username());
        }

        @Test
        @DisplayName("CLINICIAN (bslamsang) chi thay: (khong nut nao)")
        void bslamsang() {
            expectOnlyButtons(STATUS, Accounts.CLINICIAN.username());
        }

        @Test
        @DisplayName("RADIOLOGIST (bscdha) chi thay: Bỏ dở + Chốt đọc")
        void bscdha() {
            expectOnlyButtons(STATUS, Accounts.RADIOLOGIST.username(), "Bỏ dở", "Chốt đọc");
        }

        @Test
        @DisplayName("APPROVER (bsduyet) chi thay: (khong nut nao)")
        void bsduyet() {
            expectOnlyButtons(STATUS, Accounts.APPROVER.username());
        }
    }

    @Nested
    @DisplayName("Trang thai \"Đọc xong\"")
    class DocXong {

        private static final String STATUS = "Đọc xong";

        @Test
        @DisplayName("ADMIN (admin) chi thay: (khong nut nao)")
        void admin() {
            expectOnlyButtons(STATUS, Accounts.ADMIN.username());
        }

        @Test
        @DisplayName("TECHNICIAN (ktv) chi thay: (khong nut nao)")
        void ktv() {
            expectOnlyButtons(STATUS, Accounts.TECHNICIAN.username());
        }

        @Test
        @DisplayName("CLINICIAN (bslamsang) chi thay: (khong nut nao)")
        void bslamsang() {
            expectOnlyButtons(STATUS, Accounts.CLINICIAN.username());
        }

        @Test
        @DisplayName("RADIOLOGIST (bscdha) chi thay: (khong nut nao)")
        void bscdha() {
            expectOnlyButtons(STATUS, Accounts.RADIOLOGIST.username());
        }

        @Test
        @DisplayName("APPROVER (bsduyet) chi thay: Mở ca để duyệt")
        void bsduyet() {
            expectOnlyButtons(STATUS, Accounts.APPROVER.username(), "Mở ca để duyệt");
        }
    }

    @Nested
    @DisplayName("Trang thai \"Đang duyệt\"")
    class DangDuyet {

        private static final String STATUS = "Đang duyệt";

        @Test
        @DisplayName("ADMIN (admin) chi thay: (khong nut nao)")
        void admin() {
            expectOnlyButtons(STATUS, Accounts.ADMIN.username());
        }

        @Test
        @DisplayName("TECHNICIAN (ktv) chi thay: (khong nut nao)")
        void ktv() {
            expectOnlyButtons(STATUS, Accounts.TECHNICIAN.username());
        }

        @Test
        @DisplayName("CLINICIAN (bslamsang) chi thay: (khong nut nao)")
        void bslamsang() {
            expectOnlyButtons(STATUS, Accounts.CLINICIAN.username());
        }

        @Test
        @DisplayName("RADIOLOGIST (bscdha) chi thay: (khong nut nao)")
        void bscdha() {
            expectOnlyButtons(STATUS, Accounts.RADIOLOGIST.username());
        }

        @Test
        @DisplayName("APPROVER (bsduyet) chi thay: Duyệt + Trả lại để sửa")
        void bsduyet() {
            expectOnlyButtons(STATUS, Accounts.APPROVER.username(), "Duyệt", "Trả lại để sửa");
        }
    }

    @Nested
    @DisplayName("Trang thai \"Duyệt xong\"")
    class DuyetXong {

        private static final String STATUS = "Duyệt xong";

        @Test
        @DisplayName("ADMIN (admin) chi thay: Mở lại ca")
        void admin() {
            expectOnlyButtons(STATUS, Accounts.ADMIN.username(), "Mở lại ca");
        }

        @Test
        @DisplayName("TECHNICIAN (ktv) chi thay: (khong nut nao)")
        void ktv() {
            expectOnlyButtons(STATUS, Accounts.TECHNICIAN.username());
        }

        @Test
        @DisplayName("CLINICIAN (bslamsang) chi thay: (khong nut nao)")
        void bslamsang() {
            expectOnlyButtons(STATUS, Accounts.CLINICIAN.username());
        }

        @Test
        @DisplayName("RADIOLOGIST (bscdha) chi thay: (khong nut nao)")
        void bscdha() {
            expectOnlyButtons(STATUS, Accounts.RADIOLOGIST.username());
        }

        @Test
        @DisplayName("APPROVER (bsduyet) chi thay: Mở lại ca")
        void bsduyet() {
            expectOnlyButtons(STATUS, Accounts.APPROVER.username(), "Mở lại ca");
        }
    }

    @Nested
    @DisplayName("Trang thai \"Đã hủy\"")
    class DaHuy {

        private static final String STATUS = "Đã hủy";

        @Test
        @DisplayName("ADMIN (admin) chi thay: (khong nut nao)")
        void admin() {
            expectOnlyButtons(STATUS, Accounts.ADMIN.username());
        }

        @Test
        @DisplayName("TECHNICIAN (ktv) chi thay: (khong nut nao)")
        void ktv() {
            expectOnlyButtons(STATUS, Accounts.TECHNICIAN.username());
        }

        @Test
        @DisplayName("CLINICIAN (bslamsang) chi thay: (khong nut nao)")
        void bslamsang() {
            expectOnlyButtons(STATUS, Accounts.CLINICIAN.username());
        }

        @Test
        @DisplayName("RADIOLOGIST (bscdha) chi thay: (khong nut nao)")
        void bscdha() {
            expectOnlyButtons(STATUS, Accounts.RADIOLOGIST.username());
        }

        @Test
        @DisplayName("APPROVER (bsduyet) chi thay: (khong nut nao)")
        void bsduyet() {
            expectOnlyButtons(STATUS, Accounts.APPROVER.username());
        }
    }

    /** Co quyen: title la ten thao tac, nut dung duoc. */
    private void expectCreatePatientAllowed(String username) {
        Worklist.login(page, username);
        assertThat(page.getByTitle("Thêm bệnh nhân")).isEnabled();
    }

    /**
     * Thieu quyen: nut KHONG bi an ma doi title thanh ly do tu choi ({@code deniedReason()} sinh
     * text "Cần vai trò: ...") roi disable. Hanh vi nay tot cho nguoi dung vi noi ro vi sao
     * khong bam duoc.
     */
    private void expectCreatePatientDenied(String username) {
        Worklist.login(page, username);
        assertThat(page.getByTitle("Thêm bệnh nhân")).hasCount(0);
        Locator denied = page.getByTitle(Pattern.compile("^Cần vai trò:")).first();
        assertThat(denied).isVisible();
        assertThat(denied).isDisabled();
    }

    @Nested
    @DisplayName("RBAC-03: nut tao benh nhan theo vai tro")
    class Rbac03TaoBenhNhan {

        // `patient.create`: CLINICIAN, TECHNICIAN co; ADMIN/RADIOLOGIST/APPROVER khong.

        /**
         * ADMIN khong con tao duoc benh nhan tren giao dien.
         *
         * Tu commit 8ffb947 (2026-12-11) quyen {@code patient.create} da bi go khoi ADMIN cung ly
         * do voi T2 o tren (D15).
         *
         * LUU Y LECH TAI LIEU: `doc/06-rbac-matrix.md` muc 3 van ghi `POST /patients` cho phep
         * ADMIN, va backend van cho qua (`RestSupport.WRITE_ORDER_ROLES` gom ca ROLE_ADMIN). Tuc
         * hien gio giao dien an nut nhung API van nhan. Frontend khong phai lop bao ve nen day
         * khong phai lo hong, nhung hai ben dang noi khac nhau — can nhom chot roi sua mot phia.
         */
        @Test
        @DisplayName("ADMIN (admin): nut \"Thêm bệnh nhân\" bi khoa")
        void admin() {
            expectCreatePatientDenied(Accounts.ADMIN.username());
        }

        @Test
        @DisplayName("CLINICIAN (bslamsang): nut \"Thêm bệnh nhân\" dung duoc")
        void bslamsang() {
            expectCreatePatientAllowed(Accounts.CLINICIAN.username());
        }

        @Test
        @DisplayName("TECHNICIAN (ktv): nut \"Thêm bệnh nhân\" dung duoc")
        void ktv() {
            expectCreatePatientAllowed(Accounts.TECHNICIAN.username());
        }

        @Test
        @DisplayName("RADIOLOGIST (bscdha): nut \"Thêm bệnh nhân\" bi khoa")
        void bscdha() {
            expectCreatePatientDenied(Accounts.RADIOLOGIST.username());
        }

        @Test
        @DisplayName("APPROVER (bsduyet): nut \"Thêm bệnh nhân\" bi khoa")
        void bsduyet() {
            expectCreatePatientDenied(Accounts.APPROVER.username());
        }
    }

    @Test
    @DisplayName("anh chup ma tran: panel cua tung vai tro o trang thai \"Đang đọc\"")
    void screenshotMatrixAtReadingStatus() {
        for (String u : List.of(
                Accounts.ADMIN.username(), Accounts.TECHNICIAN.username(),
                Accounts.RADIOLOGIST.username(), Accounts.APPROVER.username())) {
            Worklist.login(page, u);
            if (Worklist.selectRowWithStatus(page, "Đang đọc")) {
                shot("rbac-dangdoc-" + u);
            }
            // Dang xuat de vong sau con tim thay form dang nhap (cung mot page cho ca 4 vai tro).
            page.getByText(u, new Page.GetByTextOptions().setExact(true)).first().click();
            page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Đăng xuất").setExact(true)).click();
        }
    }
}
