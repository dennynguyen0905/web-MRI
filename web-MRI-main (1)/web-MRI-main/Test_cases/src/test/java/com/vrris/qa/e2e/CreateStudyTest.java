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
import org.junit.jupiter.api.Test;

/**
 * TC-02 / US-KTV-01 / US-KTV-04 / US-BSLS-01: tao benh nhan + chi dinh + ca chup.
 *
 * <p><b>Da viet lai theo giao dien moi (2026-12-03).</b> Ban TypeScript cu kiem ba hanh vi nay
 * khong con dung nua:
 * <ul>
 *   <li>o tick "Thêm mới bệnh nhân" — da bo, thay bang nut "Tìm bệnh nhân đã có";</li>
 *   <li>dong chu "Còn thiếu: …" o chan hop thoai — da bo;</li>
 *   <li>nut "Tạo mới" bi {@code disabled} khi thieu truong — nay luon bam duoc, thieu truong thi
 *       hien thong bao o goc tren ben phai.</li>
 * </ul>
 *
 * <p>Trong so nay co bai dieu tra loi L1: form co chan NGAY SINH O TUONG LAI hay khong.
 */
@DisplayName("TC-02: hop thoai \"THÊM CA CHỤP\"")
class CreateStudyTest extends BaseE2ETest {

    /** Mo tu thanh tren — chua biet benh nhan nao. */
    private Locator openAddFromTopBar() {
        page.getByTitle("Thêm bệnh nhân").click();
        assertThat(page.getByText("THÊM CA CHỤP", new Page.GetByTextOptions().setExact(true))).isVisible();
        return page.getByRole(AriaRole.DIALOG);
    }

    /** Mo tu panel ben phai — benh nhan da biet, hien the chi doc. */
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

    /* ------------------------------------------------- Giao dien mo mac dinh */

    @Test
    @DisplayName("mo tu thanh tren: khai bao benh nhan moi, co loi tat sang tim ho so cu")
    void opensInNewPatientMode() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator dlg = openAddFromTopBar();

        // 2026-12-05: ma benh nhan do he thong tu sinh -> o ma chi hien, khong nhap duoc.
        assertThat(dlg.getByTestId("patient-code-auto")).isDisabled();
        assertThat(dlg.getByTestId("patient-code-auto")).hasAttribute("placeholder", "Tự sinh khi lưu");
        assertThat(dlg.getByLabel("Họ tên *")).isVisible();
        assertThat(dlg.getByLabel("Giới tính *")).isVisible();
        assertThat(dlg.getByLabel("Điện thoại *")).isVisible();
        assertThat(dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tìm bệnh nhân đã có"))).isVisible();

        // O tick "Thêm mới bệnh nhân" cu da bi bo han.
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

    /* ----------------------------------- Thieu truong -> thong bao goc tren phai */

    @Test
    @DisplayName("US-KTV-04 [422]: thieu truong bat buoc thi bao ly do, khong tao chi dinh")
    void missingFieldsShowToastAndDoNotSubmit() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator dlg = openAddFromTopBar();
        dlg.getByLabel("Điện thoại *").fill("0900009001");
        // Chua dien Ho ten / Gioi tinh / Dich vu chup.
        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tạo mới").setExact(true)).click();

        assertThat(toast()).isVisible();
        assertThat(toast()).containsText("Chưa hoàn thành được chỉ định");
        assertThat(toast()).containsText("Họ tên");
        assertThat(toast()).containsText("Giới tính");
        assertThat(toast()).containsText("Dịch vụ chụp");
        // Hop thoai KHONG duoc dong lai khi chua tao duoc.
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
        dlg.getByLabel("Giới tính *").selectOption(new SelectOption().setLabel("Nam"));
        dlg.getByLabel("Điện thoại *").fill("0900008103");
        fillOrder(dlg);
        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tạo mới").setExact(true)).click();

        assertThat(toast()).containsText("Họ tên");
        assertThat(dlg).isVisible();
    }

    /* ------------------------------------------------------ Thong tin bac si */

    @Test
    @DisplayName("khong bat go lai thong tin bac si: lay tu phien dang nhap, dang chi doc")
    void prescriberComesFromSession() {
        Worklist.login(page, Accounts.CLINICIAN.username());
        Locator dlg = openAddFromTopBar();

        Locator block = dlg.getByTestId("prescriber-readonly");
        assertThat(block).isVisible();
        assertThat(block).containsText(Accounts.CLINICIAN.fullName());
        // Khong con o nhap ten bac si o che do mac dinh.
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

    /* --------------------------------------------- Benh nhan da biet: chi doc */

    @Test
    @DisplayName("mo tu \"Thêm chỉ định\": hien the thong tin benh nhan o dang CHI DOC")
    void knownPatientShownReadOnly() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"));
        Locator dlg = openAddForSelectedPatient();

        Locator card = dlg.getByTestId("patient-card");
        assertThat(card).isVisible();
        // Cac nhan thong tin benh nhan deu phai co mat tren the.
        for (String label : new String[] {"Giới tính", "Tuổi", "Ngày sinh", "Điện thoại", "Mã BHXH", "Địa chỉ"}) {
            assertThat(card).containsText(label);
        }
        // Chua bam "Sửa" thi khong co o nhap nao cua phan benh nhan.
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
        // `PATCH /patients/{id}` khong doi duoc `patient_code` nen o nay phai khoa (va hien ma cu).
        assertThat(dlg.getByTestId("patient-code-auto")).isDisabled();
        assertThat(dlg.getByTestId("patient-code-auto")).not().hasValue("");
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

    /* ----------------------------------------------------------- Luong du du */

    @Test
    @DisplayName("du thong tin thi tao duoc chi dinh va bao thanh cong")
    void happyPathCreatesOrder() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertTrue(Worklist.selectRowWithStatus(page, "Chờ thực hiện"));
        Locator dlg = openAddForSelectedPatient();
        fillOrder(dlg);
        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tạo mới").setExact(true)).click();

        assertThat(page.getByTestId("toast").filter(
                new Locator.FilterOptions().setHasText("Đã tạo chỉ định và ca chụp"))).isVisible();
        assertThat(page.getByRole(AriaRole.DIALOG)).hasCount(0);
        shot("tc02-tao-thanh-cong");
    }

    /* ------------------------------------------- Ma benh nhan tu sinh (2026-12-05) */

    @Test
    @DisplayName("benh nhan moi: chi nhap ho ten, gioi tinh, SDT; ma tu sinh BN<ngay><4 so> va bao lai")
    void newPatientGetsAutoGeneratedCode() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator dlg = openAddFromTopBar();
        dlg.getByLabel("Họ tên *").fill("Benh Nhan Tu Sinh Ma");
        dlg.getByLabel("Giới tính *").selectOption(new SelectOption().setLabel("Nữ"));
        dlg.getByLabel("Điện thoại *").fill("0900 007 001");
        fillOrder(dlg);
        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tạo mới").setExact(true)).click();

        String today = LocalDate.now().toString().replace("-", "");
        Locator ok = page.getByTestId("toast").filter(
                new Locator.FilterOptions().setHasText("Đã tạo chỉ định và ca chụp"));
        assertThat(ok).isVisible();
        assertThat(ok).containsText(java.util.regex.Pattern.compile("Mã bệnh nhân: BN" + today + "\\d{4}"));
        shot("tc02-ma-benh-nhan-tu-sinh");
    }

    @Test
    @DisplayName("so dien thoai sai dinh dang thi khong gui, bao ly do")
    void invalidPhoneIsRejected() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator dlg = openAddFromTopBar();
        dlg.getByLabel("Họ tên *").fill("Sai So Dien Thoai");
        dlg.getByLabel("Giới tính *").selectOption(new SelectOption().setLabel("Nam"));
        dlg.getByLabel("Điện thoại *").fill("12345");
        fillOrder(dlg);
        dlg.getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName("Tạo mới").setExact(true)).click();

        assertThat(toast()).containsText("Số điện thoại phải gồm 10–11 chữ số");
        assertThat(dlg).isVisible();
    }

    /* --------------------------------------------- Buong / Giuong la dropdown */

    @Test
    @DisplayName("buong loc theo khoa chi dinh, giuong loc theo buong; doi buong thi xoa giuong")
    void roomAndBedAreDropdowns() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator dlg = openAddFromTopBar();
        dlg.getByRole(AriaRole.BUTTON, new Locator.GetByRoleOptions().setName("Đổi")).click();
        dlg.getByLabel("Khoa chỉ định *").selectOption(new SelectOption().setLabel("Nội tổng hợp"));

        Locator room = dlg.getByTestId("room-select");
        Locator bed = dlg.getByTestId("bed-select");
        assertEquals("select", room.evaluate("el => el.tagName.toLowerCase()"));
        assertEquals("select", bed.evaluate("el => el.tagName.toLowerCase()"));
        assertThat(bed).isDisabled();

        // Khoa Noi (seed V12): P101, P102, P103 — khong co buong cua khoa khac.
        assertThat(room.getByRole(AriaRole.OPTION,
                new Locator.GetByRoleOptions().setName("Buồng 101 (P101)"))).hasCount(1);
        assertThat(room.getByRole(AriaRole.OPTION,
                new Locator.GetByRoleOptions().setName("Buồng 201 (P201)"))).hasCount(0);

        room.selectOption("P101");
        assertThat(bed).isEnabled();
        bed.selectOption("3");
        assertThat(bed).hasValue("3");

        room.selectOption("P102");
        assertThat(bed).hasValue("");
        shot("tc02-buong-giuong-dropdown");
    }

    /* ------------------------------------------------------------- Ngay sinh */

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
     * L1 — da sua: form phai chan ngay sinh o TUONG LAI.
     *
     * <p>Nen: {@code Backend/.../rule/AgeCalculator.java} nem {@code IllegalArgumentException}
     * khi ngay sinh > hom nay, con {@code PatientCreateRequest.dateOfBirth} KHONG co
     * {@code @PastOrPresent}. Neu form cho nhap ngay sinh tuong lai va backend chap, lan doc lai
     * benh nhan do se lam API no 500.
     *
     * <p>Ban TypeScript cu chi GHI NHAN hanh vi (khong co {@code max}). Nay o nhap da co
     * {@code max} = hom nay nen test chot lai hang rao do: thieu {@code max} la test do.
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
}
