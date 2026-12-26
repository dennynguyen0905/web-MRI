package com.vrris.qa.support;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Các thao tác dùng chung trên màn worklist — bản Java của {@code fixtures/login.ts} cũ.
 */
public final class Worklist {

    /** Các nút chuyển trạng thái T2-T10 có thể hiện trong PatientPanel. */
    public static final List<String> TRANSITION_BUTTONS = List.of(
            "Đánh dấu đã có ảnh", "Hủy ca", "Mở ca để đọc", "Chốt đọc", "Bỏ dở",
            "Giải phóng khóa", "Mở ca để duyệt", "Duyệt", "Trả lại để sửa", "Mở lại ca");

    private static final List<String> DONE_TAB_STATUSES = List.of(
            "Chưa đọc", "Đang đọc", "Đọc xong", "Đang duyệt", "Duyệt xong", "Đã hủy");

    private Worklist() {}

    /**
     * Đăng nhập qua form thật (không tiêm token) để đi đúng luồng {@code RequireAuth}.
     *
     * <p>Hai ô nhập được chọn theo {@code placeholder} ({@code LoginPage.tsx} nay đã có
     * {@code id}/{@code name}/nhãn cho cả hai ô).
     */
    public static void login(Page page, String username) {
        loginRaw(page, username);
        goToWorklist(page);
    }

    /**
     * Đăng nhập và DỪNG LẠI ở trang mặc định của vai trò đó, không đi tiếp.
     *
     * Dùng khi test cần kiểm chính trang đích (ví dụ ADMIN phải vào trung tâm quản trị).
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
     * Đưa về màn worklist dù đang đứng ở đâu.
     *
     * <p>Từ 2026-12-09 ADMIN không còn vào thẳng worklist: {@code defaultRouteForUser} đẩy họ sang
     * trung tâm quản trị {@code /admin}. Worklist vẫn mở được (route {@code /worklist} còn nguyên,
     * trang admin có nút "Giám sát Worklist"), nhưng mọi test worklist đăng nhập bằng ADMIN sẽ chờ
     * mãi một cái bảng không bao giờ hiện. Hàm này nuốt khác biệt đó để các test khác không phải
     * biết vai trò nào vào trang nào.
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
     * Bảng worklist CHÍNH.
     *
     * <p>Trang có 2 bảng: bảng chính và bảng "phiếu liên quan" nằm dưới nó. Hai bảng
     * dùng trùng nhiều tiêu đề ({@code Họ tên}, {@code Trạng thái}), nên mọi assert về cột phải
     * khoanh vùng bảng chính, nếu không sẽ dính lỗi strict mode.
     */
    public static Locator mainTable(Page page) {
        return page.getByRole(AriaRole.TABLE).first();
    }

    /** Tiêu đề cột của bảng chính. */
    public static Locator column(Page page, String name) {
        return mainTable(page).getByRole(AriaRole.COLUMNHEADER,
                new Locator.GetByRoleOptions().setName(name).setExact(true));
    }

    public static Locator rows(Page page) {
        return mainTable(page).locator("tbody tr");
    }

    /**
     * Chọn một hàng đúng trạng thái cần kiểm rồi mở PatientPanel.
     *
     * <p>{@code SCHEDULED} nằm ở tab "Chờ"; 6 trạng thái còn lại nằm ở tab "Đã thực hiện" và phải
     * tick checkbox trạng thái tương ứng trên thanh lọc.
     *
     * @return {@code false} khi không có hàng nào ở trạng thái đó — test gọi tự quyết định bỏ qua.
     */
    public static boolean selectRowWithStatus(Page page, String statusLabel) {
        if ("Chờ thực hiện".equals(statusLabel)) {
            page.getByRole(AriaRole.TAB, new Page.GetByRoleOptions().setName(Pattern.compile("^Chờ \\("))).click();
        } else {
            page.getByRole(AriaRole.TAB,
                    new Page.GetByRoleOptions().setName("Đã thực hiện").setExact(true)).click();
            for (String other : DONE_TAB_STATUSES) {
                // KHÔNG dùng Pattern.quote() ở đây. Playwright chuyển java.util.regex.Pattern sang
                // RegExp của JavaScript bằng cách gửi nguyên chuỗi mẫu sang trình duyệt, mà JS
                // KHÔNG hiểu cú pháp \Q...\E của Java -> mẫu trở thành "QChưa đọcE" và không bao
                // giờ khớp, test chờ đến hết giờ. Nhãn trạng thái không có ký tự đặc biệt của
                // biểu thức chính quy nên ghép thẳng là an toàn.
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
     * Panel chi tiết bên phải.
     *
     * <p>Phải khoanh vùng: sau T6 app tự mở hộp thoại "Báo cáo kết quả", mà hộp thoại đó cũng có
     * nút "Duyệt"/"Trả lại để sửa" riêng. Không khoanh thì {@code getByRole(BUTTON, "Duyệt")}
     * khớp 2 phần tử và dính lỗi strict mode.
     */
    public static Locator panel(Page page) {
        return page.locator("aside").last();
    }

    /** Nút trong panel chi tiết, tìm theo tên chính xác. */
    public static Locator panelButton(Page page, String name) {
        return panel(page).getByRole(AriaRole.BUTTON,
                new Locator.GetByRoleOptions().setName(name).setExact(true));
    }

    /**
     * Giá trị một ô thông tin trong PatientPanel, lấy theo NHÃN chứ không theo thứ tự DOM.
     *
     * <p>Ví dụ {@code panelField(page, "Đang duyệt")} trả về tên bác sĩ đang mở duyệt ca.
     * Trả về {@code null} khi panel không có ô đó.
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
     * Chọn hàng đầu tiên ở trạng thái {@code statusLabel} mà ô {@code holderLabel} của panel
     * khớp (hoặc KHÔNG khớp, tùy {@code shouldMatch}) với {@code holderFullName}.
     *
     * <p>Dùng để dựng hai tình huống đối nhau của luật khóa mềm: ca do CHÍNH mình giữ, và ca do
     * NGƯỜI KHÁC giữ.
     *
     * @return {@code false} khi không có hàng nào thỏa — test gọi tự quyết định bỏ qua.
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

    /** Các nút chuyển trạng thái đang hiện trong PatientPanel, đã sắp xếp. */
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
