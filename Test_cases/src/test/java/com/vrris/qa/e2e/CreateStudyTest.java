package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import com.microsoft.playwright.options.SelectOption;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/**
 * TC-02 / US-KTV-01 / US-KTV-04 / US-BSLS-01: tạo bệnh nhân + chỉ định + ca chụp.
 *
 * <p><b>Đã viết lại theo giao diện mới (2026-12-03).</b> Bản TypeScript cũ kiểm ba hành vi nay
 * không còn đúng nữa:
 * <ul>
 *   <li>ô tick "Thêm mới bệnh nhân" — đã bỏ, thay bằng nút "Tìm bệnh nhân đã có";</li>
 *   <li>dòng chữ "Còn thiếu: …" ở chân hộp thoại — đã bỏ;</li>
 *   <li>nút "Tạo mới" bị {@code disabled} khi thiếu trường — nay luôn bấm được, thiếu trường thì
 *       hiện thông báo ở góc trên bên phải.</li>
 * </ul>
 *
 * <p>Trong số này có bài điều tra lỗi L1: form có chặn NGÀY SINH Ở TƯƠNG LAI hay không.
 */
@DisplayName("TC-02: hop thoai \"THÊM CA CHỤP\"")
class CreateStudyTest extends BaseE2ETest {

    /** Mở từ thanh trên — chưa biết bệnh nhân nào. */
    private Locator openAddFromTopBar() {
        page.getByTitle("Thêm bệnh nhân").click();
        assertThat(page.getByText("THÊM CA CHỤP", new Page.GetByTextOptions().setExact(true))).isVisible();
        return page.getByRole(AriaRole.DIALOG);
    }

    /** Mở từ panel bên phải — bệnh nhân đã biết, hiện thẻ chỉ đọc. */
    private Locator openAddForSelectedPatient() {
        page.getByRole(AriaRole.BUTTON,
                new Page.GetByRoleOptions().setName("Thêm chỉ định").setExact(true)).click();
        assertThat(page.getByText("THÊM CA CHỤP", new Page.GetByTextOptions().setExact(true))).isVisible();
        return page.getByRole(AriaRole.DIALOG);
    }

    private void fillOrder(Locator dlg) {
        dlg.getByLabel("Dịch vụ chụp *").selectOption(new SelectOption().setIndex(1));
    }

    private Locator toast() {
        return page.getByTestId("toast").first();
    }

    /* ------------------------------------------------- Giao diện mở mặc định */

    @Test
    @DisplayName("mo tu thanh tren: khai bao benh nhan moi, co loi tat sang tim ho so cu")
    void opensInNewPatientMode() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator dlg = openAddFromTopBar();

        // Mã bệnh nhân do hệ thống cấp theo thứ tự trong ngày -> KHÔNG còn ô nhập, chỉ là ô chỉ đọc.
        assertEquals(0, dlg.getByLabel("Mã bệnh nhân *").count(),
                "Ma benh nhan khong duoc la o nhap bat buoc nua");
        assertThat(dlg.getByTestId("patient-code-box")).containsText("Tự cấp khi lưu");
        assertThat(dlg.getByLabel("Họ tên *")).isVisible();
        assertThat(dlg.getByLabel("Điện thoại")).isVisible();
        assertThat(dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tìm bệnh nhân đã có"))).isVisible();

        // Ô tick "Thêm mới bệnh nhân" cũ đã bị bỏ hẳn.
        assertEquals(0, dlg.getByRole(AriaRole.CHECKBOX,
                new Locator.GetByRoleOptions().setName("Thêm mới bệnh nhân")).count());
        shot("tc02-modal-them-ca-chup");
    }

    @Test
    @DisplayName("bo dong \"Còn thiếu: …\" mo o chan hop thoai")
    void missingFieldHintRemoved() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        openAddFromTopBar();
        assertEquals(0, page.getByText(java.util.regex.Pattern.compile("^Còn thiếu:")).count(),
                "Dong \"Còn thiếu:\" phai bi bo, thay bang thong bao goc tren ben phai");
    }

    @Test
    @DisplayName("nut \"Tạo mới\" luon bam duoc, khong con bi khoa khi thieu truong")
    void createButtonNeverDisabled() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator dlg = openAddFromTopBar();
        assertThat(dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tạo mới").setExact(true))).isEnabled();
    }

    /* ----------------------------------- Thiếu trường -> thông báo góc trên phải */

    @Test
    @DisplayName("US-KTV-04 [422]: thieu truong bat buoc thi bao ly do, khong tao chi dinh")
    void missingFieldsShowToastAndDoNotSubmit() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator dlg = openAddFromTopBar();
        // Chưa điền Họ tên / Dịch vụ chụp (mã bệnh nhân không còn phải điền).
        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tạo mới").setExact(true)).click();

        assertThat(toast()).isVisible();
        assertThat(toast()).containsText("Chưa hoàn thành được chỉ định");
        assertThat(toast()).containsText("Họ tên");
        assertThat(toast()).containsText("Dịch vụ chụp");
        // Hộp thoại KHÔNG được đóng lại khi chưa tạo được.
        assertThat(dlg).isVisible();
        shot("tc02-thieu-truong-thong-bao");
    }

    @Test
    @DisplayName("thong bao nam o goc tren ben phai man hinh")
    void toastSitsInTopRightCorner() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator dlg = openAddFromTopBar();
        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tạo mới").setExact(true)).click();
        assertThat(toast()).isVisible();

        var box = page.getByTestId("toast-viewport").boundingBox();
        var viewport = page.viewportSize();
        assertTrue(box.y < viewport.height * 0.25,
                "Thong bao phai nam o nua TREN man hinh, dang o y=" + box.y);
        assertTrue(box.x + box.width > viewport.width * 0.75,
                "Thong bao phai nam o nua PHAI man hinh, dang ket thuc o x=" + (box.x + box.width));
    }

    @Test
    @DisplayName("ho ten chi gom khoang trang vay coi nhu con thieu")
    void whitespaceOnlyNameCountsAsMissing() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator dlg = openAddFromTopBar();
        dlg.getByLabel("Họ tên *").fill("      ");
        fillOrder(dlg);
        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tạo mới").setExact(true)).click();

        assertThat(toast()).containsText("Họ tên");
        assertThat(dlg).isVisible();
    }

    /* ------------------------------------------------------ Thông tin bác sĩ */

    @Test
    @DisplayName("khong bat go lai thong tin bac si: lay tu phien dang nhap, dang chi doc")
    void prescriberComesFromSession() {
        Worklist.login(page, Accounts.CLINICIAN.username());
        Locator dlg = openAddFromTopBar();

        Locator block = dlg.getByTestId("prescriber-readonly");
        assertThat(block).isVisible();
        assertThat(block).containsText(Accounts.CLINICIAN.fullName());
        // Không còn ô nhập tên bác sĩ ở chế độ mặc định.
        assertEquals(0, dlg.getByLabel("Bác sĩ chỉ định *").count());
        shot("tc02-bac-si-tu-phien-dang-nhap");
    }

    @Test
    @DisplayName("nut \"Đổi\" mo lai o nhap cho truong hop nhap ho bac si khac")
    void changePrescriberRevealsInputs() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator dlg = openAddFromTopBar();
        dlg.getByRole(AriaRole.BUTTON, new Locator.GetByRoleOptions().setName("Đổi")).click();

        assertThat(dlg.getByLabel("Bác sĩ chỉ định *")).isVisible();
        assertThat(dlg.getByLabel("Khoa chỉ định *")).isVisible();
        dlg.getByLabel("Bác sĩ chỉ định *").fill("BS. Kiem Thu");
        assertThat(dlg.getByLabel("Bác sĩ chỉ định *")).hasValue("BS. Kiem Thu");
    }

    /* --------------------------------------------- Bệnh nhân đã biết: chỉ đọc */

    @Test
    @DisplayName("mo tu \"Thêm chỉ định\": hien the thong tin benh nhan o dang CHI DOC")
    void knownPatientShownReadOnly() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"));
        Locator dlg = openAddForSelectedPatient();

        Locator card = dlg.getByTestId("patient-card");
        assertThat(card).isVisible();
        // Các nhãn thông tin bệnh nhân đều phải có mặt trên thẻ.
        for (String label : new String[] {"Giới tính", "Tuổi", "Ngày sinh", "Điện thoại", "Mã BHXH", "Địa chỉ"}) {
            assertThat(card).containsText(label);
        }
        // Chưa bấm "Sửa" thì không có ô nhập nào của phần bệnh nhân.
        assertEquals(0, dlg.getByLabel("Họ tên *").count(), "Chua bam Sua thi khong duoc co o nhap ho ten");
        shot("tc02-the-benh-nhan-chi-doc");
    }

    @Test
    @DisplayName("nut \"Sửa thông tin bệnh nhân\" mo khoa cac o, ma benh nhan van khoa")
    void editPatientUnlocksFields() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"));
        Locator dlg = openAddForSelectedPatient();

        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Sửa thông tin bệnh nhân")).click();

        assertThat(dlg.getByLabel("Họ tên *")).isVisible();
        assertThat(dlg.getByLabel("Điện thoại")).isVisible();
        assertThat(dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Lưu thông tin bệnh nhân"))).isVisible();
        // `PATCH /patients/{id}` không đổi được `patient_code`: ô này là ô chỉ đọc, hiện mã hiện tại.
        assertEquals(0, dlg.getByLabel("Mã bệnh nhân *").count());
        assertThat(dlg.getByTestId("patient-code-box")).containsText("BN");
        shot("tc02-sua-thong-tin-benh-nhan");
    }

    @Test
    @DisplayName("\"Thôi sửa\" tra the ve dang chi doc")
    void cancelEditReturnsToReadOnly() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"));
        Locator dlg = openAddForSelectedPatient();

        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Sửa thông tin bệnh nhân")).click();
        dlg.getByRole(AriaRole.BUTTON, new Locator.GetByRoleOptions().setName("Thôi sửa")).click();
        assertThat(dlg.getByTestId("patient-card")).isVisible();
    }

    /* ----------------------------------------------------------- Luồng đầy đủ */

    @Test
    @DisplayName("du thong tin thi tao duoc chi dinh va bao thanh cong")
    void happyPathCreatesOrder() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"));
        Locator dlg = openAddForSelectedPatient();
        fillOrder(dlg);
        Locator create = dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tạo mới").setExact(true));

        // Hồ sơ cũ chưa có Mã BHXH (bắt buộc từ 2026-12-23) thì bị chặn tạo ca, cho tới khi KTV bổ sung.
        create.click();
        assertThat(toast()).containsText("Mã BHXH (hồ sơ chưa có");
        assertThat(dlg).isVisible();

        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Sửa thông tin bệnh nhân")).click();
        dlg.getByLabel("Mã BHXH").fill("HT4019900000004");
        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Lưu thông tin bệnh nhân")).click();
        assertThat(page.getByTestId("toast").filter(
                new Locator.FilterOptions().setHasText("Đã lưu thông tin bệnh nhân"))).isVisible();
        create.click();

        assertThat(page.getByTestId("toast").filter(
                new Locator.FilterOptions().setHasText("Đã tạo chỉ định và ca chụp"))).isVisible();
        assertThat(page.getByRole(AriaRole.DIALOG)).hasCount(0);
        shot("tc02-tao-thanh-cong");
    }

    /* ------------------------------------------------------------- Ngày sinh */

    @Test
    @DisplayName("co o chon do chinh xac ngay sinh voi 3 muc")
    void dobPrecisionHasThreeOptions() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator dlg = openAddFromTopBar();
        Locator sel = dlg.getByLabel("Độ chính xác ngày sinh");
        assertThat(sel).isVisible();
        for (String label : new String[] {"Đủ ngày", "Chỉ tháng", "Chỉ năm"}) {
            assertThat(sel.getByRole(AriaRole.OPTION,
                    new Locator.GetByRoleOptions().setName(label))).hasCount(1);
        }
    }

    /**
     * L1 — đã sửa: form phải chặn ngày sinh ở TƯƠNG LAI.
     *
     * <p>Nền: {@code Backend/.../rule/AgeCalculator.java} ném {@code IllegalArgumentException}
     * khi ngày sinh > hôm nay, còn {@code PatientCreateRequest.dateOfBirth} KHÔNG có
     * {@code @PastOrPresent}. Nếu form cho nhập ngày sinh tương lai thì request tạo bệnh nhân bị
     * API trả 500 (lỗi ném ra lúc tính tuổi cho response, giao dịch rollback).
     *
     * <p>Bản TypeScript cũ chỉ GHI NHẬN hành vi (không có {@code max}). Nay ô nhập đã có
     * {@code max} = hôm nay nên test chốt lại hàng rào đó: thiếu {@code max} là test đỏ.
     */
    @Test
    @DisplayName("L1: o nhap ngay sinh chan ngay o tuong lai bang thuoc tinh max")
    void dobInputBlocksFutureDates() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator dlg = openAddFromTopBar();
        Locator dob = dlg.getByLabel("Ngày sinh", new Locator.GetByLabelOptions().setExact(true));

        String max = dob.getAttribute("max");
        assertEquals(LocalDate.now().toString(), max,
                "input[type=date] phai co max = hom nay de chan ngay sinh tuong lai (loi L1)");

        dob.fill("2030-01-01");
        boolean valid = (Boolean) dob.evaluate("el => el.checkValidity()");
        assertFalse(valid, "Ngay sinh 2030-01-01 phai bi trinh duyet danh dau khong hop le");
        shot("L1-ngay-sinh-tuong-lai-bi-chan");
    }

    /* ============================== Mã hệ thống tự cấp (YC 2026-12-05) */

    /**
     * Ba yêu cầu của nhóm về hộp thoại thêm bệnh nhân / thêm chỉ định:
     *
     * <ol>
     *   <li>mã bệnh nhân KHÔNG bắt gõ tay — hệ thống cấp theo thứ tự trong ngày
     *       ({@code rule.PatientCodeGenerator}: "BN" + YYMMDD + 3 chữ số);</li>
     *   <li>buồng và giường phải là ô CHỌN, không phải ô gõ;</li>
     *   <li>mã LSVV tự sinh mỗi lần tạo ca mới; thêm chỉ định vào ca đang chọn thì dùng lại
     *       đúng mã lần khám của ca đó, bác sĩ không gõ và không sửa được.</li>
     * </ol>
     */
    @Nested
    @DisplayName("Ma he thong tu cap, khong bat go tay")
    class SystemAssignedCodes {

        @Test
        @DisplayName("khong con o go \"Mã bệnh nhân\"; hien o chi doc \"Tự cấp khi lưu\"")
        void patientCodeIsNotTyped() {
            Worklist.login(page, Accounts.CLINICIAN.username());
            Locator dlg = openAddFromTopBar();

            assertEquals(0, dlg.getByLabel("Mã bệnh nhân *").count(),
                    "ma benh nhan phai do he thong cap, khong duoc la o nhap");
            Locator box = dlg.getByTestId("patient-code-box");
            assertThat(box).isVisible();
            assertThat(box).containsText("Tự cấp khi lưu");
        }

        @Test
        @DisplayName("ma LSVV la o chi doc, khong go va khong sua duoc")
        void visitCodeIsNotTyped() {
            Worklist.login(page, Accounts.CLINICIAN.username());
            Locator dlg = openAddFromTopBar();

            Locator box = dlg.getByTestId("visit-code-box");
            assertThat(box).isVisible();
            assertThat(box).containsText("Hệ thống tự cấp khi tạo");
            assertEquals(0, box.locator("input").count(), "o ma LSVV khong duoc chua the nhap");
        }

        @Test
        @DisplayName("buong va giuong la o CHON chu khong phai o go")
        void roomAndBedAreDropdowns() {
            Worklist.login(page, Accounts.CLINICIAN.username());
            Locator dlg = openAddFromTopBar();

            for (String label : new String[] {"Buồng", "Giường"}) {
                Locator f = dlg.getByLabel(label).first();
                assertThat(f).isVisible();
                assertEquals("select", f.evaluate("el => el.tagName.toLowerCase()"),
                        "truong \"" + label + "\" phai la danh sach chon");
            }
        }

        @Test
        @DisplayName("ho ten + gioi tinh (Nam/Nu) + ma BHXH la du: he thong cap ma theo thu tu trong ngay")
        void onlyNamePhoneGenderNeeded() {
            Worklist.login(page, Accounts.CLINICIAN.username());
            Locator dlg = openAddFromTopBar();

            dlg.getByLabel("Họ tên *").fill("Nguyễn Văn Kiểm Thử");
            dlg.getByLabel("Điện thoại").fill("0901234567");
            dlg.getByLabel("Giới tính").selectOption(new SelectOption().setLabel("Nam"));
            dlg.getByLabel("Mã BHXH").fill("HT4019900000003");
            fillOrder(dlg);
            dlg.getByRole(AriaRole.BUTTON,
                    new Locator.GetByRoleOptions().setName("Tạo mới").setExact(true)).click();
            page.waitForTimeout(1500);

            Locator ok = page.getByTestId("toast").filter(
                    new Locator.FilterOptions().setHasText("Đã tạo chỉ định và ca chụp"));
            assertThat(ok).isVisible();
            String text = ok.first().innerText();
            assertTrue(text.matches("(?s).*BN\\d{6}\\d{3}.*"),
                    "thong bao phai bao ma he thong vua cap dang BN+YYMMDD+3 so, dang la: " + text);
            shot("yc-ma-benh-nhan-tu-cap");
        }

        @Test
        @DisplayName("them chi dinh vao ca dang chon thi dung lai dung ma LSVV cua ca do")
        void addingOrderReusesVisitCodeOfSelectedStudy() {
            Worklist.login(page, Accounts.CLINICIAN.username());
            assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"));

            Locator dlg = openAddForSelectedPatient();
            String shown = dlg.getByTestId("visit-code-box").innerText().trim();
            assertTrue(shown.matches("VV\\d{9}"),
                    "phai hien lai ma LSVV cua ca dang chon, dang la: " + shown);
            assertEquals(0, dlg.getByTestId("visit-code-box").locator("input").count(),
                    "ma LSVV ke thua van phai la chi doc");
            shot("yc-lsvv-ke-thua");
        }
    }
}
