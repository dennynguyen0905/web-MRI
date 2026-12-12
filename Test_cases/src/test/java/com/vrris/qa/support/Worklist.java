package com.vrris.qa.support;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Cac thao tac dung chung tren man worklist — ban Java cua {@code fixtures/login.ts} cu.
 */
public final class Worklist {

    /** Cac nut chuyen trang thai T2-T10 co the hien trong PatientPanel. */
    public static final List<String> TRANSITION_BUTTONS = List.of(
            "Đánh dấu đã có ảnh", "Hủy ca", "Mở ca để đọc", "Chốt đọc", "Bỏ dở",
            "Giải phóng khóa", "Mở ca để duyệt", "Duyệt", "Trả lại để sửa", "Mở lại ca");

    private static final List<String> DONE_TAB_STATUSES = List.of(
            "Chưa đọc", "Đang đọc", "Đọc xong", "Đang duyệt", "Duyệt xong", "Đã hủy");

    private Worklist() {}

    /**
     * Dang nhap qua form that (khong tiem token) de di dung luong {@code RequireAuth}.
     *
     * <p>Hai o nhap o {@code LoginPage.tsx} khong co {@code id}/{@code name}/{@code aria-label},
     * chi co {@code placeholder} — nen o day dung placeholder. Diem yeu a11y nay da ghi trong
     * bao cao loi.
     */
    public static void login(Page page, String username) {
        loginRaw(page, username);
        goToWorklist(page);
    }

    /**
     * Dang nhap va DUNG LAI o trang mac dinh cua vai tro do, khong di tiep.
     *
     * Dung khi test can kiem chinh trang dich (vi du ADMIN phai vao trung tam quan tri).
     */
    public static void loginRaw(Page page, String username) {
        page.navigate("/");
        page.getByPlaceholder("Nhập tên đăng nhập").fill(username);
        page.getByPlaceholder("Nhập mật khẩu").fill(Accounts.DEMO_PASSWORD);
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Đăng nhập").setExact(true)).click();
        page.getByPlaceholder("Nhập tên đăng nhập").waitFor(
                new Locator.WaitForOptions().setState(com.microsoft.playwright.options.WaitForSelectorState.DETACHED));
    }

    /**
     * Dua ve man worklist du dang dung o dau.
     *
     * <p>Tu 2026-12-09 ADMIN khong con vao thang worklist: {@code defaultRouteForUser} day ho sang
     * trung tam quan tri {@code /admin}. Worklist van mo duoc (route {@code /worklist} con nguyen,
     * trang admin co nut "Giám sát Worklist"), nhung moi test worklist dang nhap bang ADMIN se cho
     * mai mot cai bang khong bao gio hien. Ham nay nuot khac biet do de cac test khac khong phai
     * biet vai tro nao vao trang nao.
     */
    public static void goToWorklist(Page page) {
        if (page.url().contains("/admin")) {
            Locator link = page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName("Giám sát Worklist"));
            if (link.count() > 0) {
                link.first().click();
            } else {
                page.navigate("/worklist");
            }
        }
        mainTable(page).waitFor(new Locator.WaitForOptions()
                .setState(com.microsoft.playwright.options.WaitForSelectorState.VISIBLE));
    }

    /**
     * Bang worklist CHINH.
     *
     * <p>Trang co 2 bang: bang chinh va bang "phieu lien quan" trong panel ben phai. Hai bang
     * dung trung nhieu tieu de ({@code Họ tên}, {@code Trạng thái}), nen moi assert ve cot phai
     * khoanh vung bang chinh, neu khong se dinh loi strict mode.
     */
    public static Locator mainTable(Page page) {
        return page.getByRole(AriaRole.TABLE).first();
    }

    /** Tieu de cot cua bang chinh. */
    public static Locator column(Page page, String name) {
        return mainTable(page).getByRole(AriaRole.COLUMNHEADER,
                new Locator.GetByRoleOptions().setName(name).setExact(true));
    }

    public static Locator rows(Page page) {
        return mainTable(page).locator("tbody tr");
    }

    /**
     * Chon mot hang dung trang thai can kiem roi mo PatientPanel.
     *
     * <p>{@code SCHEDULED} nam o tab "Chờ"; 6 trang thai con lai nam o tab "Đã thực hiện" va phai
     * tick checkbox trang thai tuong ung tren thanh loc.
     *
     * @return {@code false} khi khong co hang nao o trang thai do — test goi tu quyet dinh bo qua.
     */
    public static boolean selectRowWithStatus(Page page, String statusLabel) {
        if ("Chờ thực hiện".equals(statusLabel)) {
            page.getByRole(AriaRole.TAB, new Page.GetByRoleOptions().setName(Pattern.compile("^Chờ \\("))).click();
        } else {
            page.getByRole(AriaRole.TAB,
                    new Page.GetByRoleOptions().setName("Đã thực hiện").setExact(true)).click();
            for (String other : DONE_TAB_STATUSES) {
                // KHONG dung Pattern.quote() o day. Playwright chuyen java.util.regex.Pattern sang
                // RegExp cua JavaScript bang cach gui nguyen chuoi mau sang trinh duyet, ma JS
                // KHONG hieu cu phap \Q...\E cua Java -> mau tro thanh "QChua docE" va khong bao
                // gio khop, test cho den het gio. Nhan trang thai khong co ky tu dac biet cua
                // bieu thuc chinh quy nen ghep thang la an toan.
                Locator cb = page.getByRole(AriaRole.CHECKBOX,
                        new Page.GetByRoleOptions().setName(Pattern.compile("^" + other)));
                boolean want = other.equals(statusLabel);
                if (cb.isChecked() != want) {
                    cb.setChecked(want);
                }
            }
        }
        page.waitForTimeout(400);
        if (rows(page).count() == 0) {
            return false;
        }
        rows(page).first().click();
        return true;
    }

    /**
     * Panel chi tiet ben phai.
     *
     * <p>Phai khoanh vung: sau T6 app tu mo hop thoai "Báo cáo kết quả", ma hop thoai do cung co
     * nut "Duyệt"/"Trả lại để sửa" rieng. Khong khoanh thi {@code getByRole(BUTTON, "Duyệt")}
     * khop 2 phan tu va dinh loi strict mode.
     */
    public static Locator panel(Page page) {
        return page.locator("aside").last();
    }

    /** Nut trong panel chi tiet, tim theo ten chinh xac. */
    public static Locator panelButton(Page page, String name) {
        return panel(page).getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName(name).setExact(true));
    }

    /**
     * Gia tri mot o thong tin trong PatientPanel, lay theo NHAN chu khong theo thu tu DOM.
     *
     * <p>Vi du {@code panelField(page, "Đang duyệt")} tra ve ten bac si dang mo duyet ca.
     * Tra ve {@code null} khi panel khong co o do.
     */
    public static String panelField(Page page, String label) {
        Locator cell = page.locator("[data-field=\"" + label + "\"]");
        if (cell.count() == 0) {
            return null;
        }
        String text = cell.first().innerText().trim();
        return text.startsWith(label) ? text.substring(label.length()).trim() : text;
    }

    /**
     * Chon hang dau tien o trang thai {@code statusLabel} ma o {@code holderLabel} cua panel
     * khop (hoac KHONG khop, tuy {@code shouldMatch}) voi {@code holderFullName}.
     *
     * <p>Dung de dung hai tinh huong doi nhau cua luat khoa mem: ca do CHINH minh giu, va ca do
     * NGUOI KHAC giu.
     *
     * @return {@code false} khi khong co hang nao thoa — test goi tu quyet dinh bo qua.
     */
    public static boolean selectRowByHolder(
            Page page, String statusLabel, String holderLabel, String holderFullName, boolean shouldMatch) {
        if (!selectRowWithStatus(page, statusLabel)) {
            return false;
        }
        Locator rows = rows(page);
        int n = rows.count();
        for (int i = 0; i < n; i++) {
            rows.nth(i).click();
            page.waitForTimeout(350);
            String holder = panelField(page, holderLabel);
            if (holder != null && holderFullName.equals(holder) == shouldMatch) {
                return true;
            }
        }
        return false;
    }

    /** Cac nut chuyen trang thai dang hien trong PatientPanel, da sap xep. */
    public static List<String> visibleTransitionButtons(Page page) {
        List<String> found = new ArrayList<>();
        for (String name : TRANSITION_BUTTONS) {
            if (page.getByRole(AriaRole.BUTTON,
                    new Page.GetByRoleOptions().setName(name).setExact(true)).count() > 0) {
                found.add(name);
            }
        }
        Collections.sort(found);
        return found;
    }
}
