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
 * MA TRẬN QUYỀN Ở TẦNG GIAO DIỆN — 5 vai trò x 7 trạng thái.
 *
 * <p>Đây là vùng rủi ro cao nhất của frontend và trước test này phủ 0%: backend có
 * RBAC-01..15 chặn rất chắc, nhưng không backend nào kiểm được "PatientPanel có đúng nút
 * không". Lỗi "hiện nút không được phép" chỉ lộ ra ở đây.
 *
 * <p>Đặc tả: {@code doc/06b-ui-permission-spec.md} mục 2 + bảng PERMISSIONS trong
 * {@code Frontend/src/shared/lib/auth.ts}. Liên quan RBAC-03/04/05/06 ({@code doc/06} mục 8).
 *
 * <p>Bảng quyền (auth.ts): ADMIN không có report.write/report.approve (D15);
 * RADIOLOGIST chỉ report.write; APPROVER có report.approve + study.reopen;
 * TECHNICIAN có study.markReceived + study.cancel; CLINICIAN không có bước chuyển nào.
 *
 * <p>Bản TypeScript cũ sinh 35 test bằng hai vòng lặp lồng nhau trên hằng số {@code EXPECTED}.
 * Bản Java viết thẳng 35 phương thức: mỗi test cần một {@code BrowserContext} riêng (xem
 * {@code BaseE2ETest#openContext()}), nên không thể gom vào một {@code @TestFactory} dùng chung
 * một {@code page} — đăng nhập lần hai trên cùng một phiên sẽ không tìm ra được form đăng nhập.
 */
@DisplayName("Ma tran quyen o tang giao dien")
class RbacUiTest extends BaseE2ETest {

    /**
     * Một ô của ma trận {@code EXPECTED}: đăng nhập, chọn một hàng đúng trạng thái, rồi đối chiếu
     * danh sách nút chuyển trạng thái đang hiện.
     *
     * <p>Không có ca nào ở trạng thái cần kiểm trong seed thì bỏ qua test (tương đương
     * {@code test.skip(!found, ...)} bản TypeScript), không báo đỏ.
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
         * ADMIN không còn nút "Đánh dấu đã có ảnh" (T2).
         *
         * Từ commit 8ffb947 (2026-12-11) quyền {@code study.markReceived} đã bị gỡ khỏi ADMIN:
         * "ADMIN chỉ quản trị và xử lý ngoại lệ: không nhập dữ liệu nghiệp vụ" (nguyên tắc D15).
         * Còn "Hủy ca" (T10) là xử lý ngoại lệ nên ADMIN vẫn giữ.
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

    /** Có quyền: title là tên thao tác, nút dùng được. */
    private void expectCreatePatientAllowed(String username) {
        Worklist.login(page, username);
        assertThat(page.getByTitle("Thêm bệnh nhân")).isEnabled();
    }

    /**
     * Thiếu quyền: nút KHÔNG bị ẩn mà đổi title thành lý do từ chối ({@code deniedReason()} sinh
     * text "Cần vai trò: ...") rồi disable. Hành vi này tốt cho người dùng vì nói rõ vì sao
     * không bấm được.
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

        // `patient.create`: CLINICIAN, TECHNICIAN có; ADMIN/RADIOLOGIST/APPROVER không.

        /**
         * ADMIN không còn tạo được bệnh nhân trên giao diện.
         *
         * Từ commit 8ffb947 (2026-12-11) quyền {@code patient.create} đã bị gỡ khỏi ADMIN cùng lý
         * do với T2 ở trên (D15).
         *
         * Backend cũng chặn: {@code RestSupport.WRITE_ORDER_ROLES} chỉ gồm CLINICIAN và TECHNICIAN,
         * khớp {@code doc/06-rbac-matrix.md} mục 3 ({@code POST /patients} không cho ADMIN).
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
            // Đăng xuất để vòng sau còn tìm thấy form đăng nhập (cùng một page cho cả 4 vai trò).
            page.getByText(u, new Page.GetByTextOptions().setExact(true)).first().click();
            page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Đăng xuất").setExact(true)).click();
        }
    }
}
