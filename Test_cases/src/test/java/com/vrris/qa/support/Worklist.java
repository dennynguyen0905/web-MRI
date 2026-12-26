package com.vrris.qa.support;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Các thao tác dùng chung trên màn worklist — bản Java của {@code fixtures/login.ts} cũ.
 */
public final class Worklist {

    /** Các nút chuyển trạng thái T2-T10 có thể hiện trong PatientPanel. */
    public static final List<String> TRANSITION_BUTTONS = List.of(
            "Đánh dấu đã có ảnh", "Hủy ca", "Mở ca để đọc", "Chốt đọc", "Bỏ dở",
            "Giải phóng khóa", "Mở ca để duyệt", "Duyệt", "Trả lại để sửa", "Mở lại ca");

    /**
     * Năm tab của worklist, đúng thứ tự hiển thị ({@code WORKLIST_TABS} trong
     * {@code Frontend/src/shared/lib/status.ts}).
     */
    public static final List<String> TABS =
            List.of("Tất cả", "Chờ chụp / Chờ đọc", "Đang duyệt", "Duyệt xong", "Đã hủy");

    /**
     * Tab trạng thái (không tính "Tất cả") → nhãn các trạng thái thuộc tab đó. Bốn tab phủ đủ 7
     * trạng thái và không chồng nhau.
     */
    public static final Map<String, List<String>> TAB_STATUSES;

    static {
        Map<String, List<String>> m = new LinkedHashMap<>();
        m.put("Chờ chụp / Chờ đọc", List.of("Chờ thực hiện", "Chưa đọc", "Đang đọc"));
        m.put("Đang duyệt", List.of("Đọc xong", "Đang duyệt"));
        m.put("Duyệt xong", List.of("Duyệt xong"));
        m.put("Đã hủy", List.of("Đã hủy"));
        TAB_STATUSES = Collections.unmodifiableMap(m);
    }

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
     * Tab có nhãn {@code label}. Tên truy cập của tab có dạng {@code "<nhãn> (<số>)"}, ví dụ
     * {@code "Chờ chụp / Chờ đọc (24)"}.
     *
     * <p>KHÔNG dùng {@code Pattern.quote()} ở đây. Playwright chuyển {@link Pattern} sang RegExp của
     * JavaScript bằng cách gửi nguyên chuỗi mẫu sang trình duyệt, mà JS KHÔNG hiểu cú pháp
     * {@code \Q...\E} của Java -> mẫu không bao giờ khớp, test chờ đến hết giờ. Nhãn tab không có
     * ký tự đặc biệt của biểu thức chính quy nên ghép thẳng là an toàn — trừ dấu {@code /}: Playwright
     * ghép mẫu thành bộ chọn {@code tab[name=/.../]}, nên {@code /} trần trong "Chờ chụp / Chờ đọc"
     * đóng mẫu quá sớm và báo {@code InvalidSelectorError}. Phải thoát thành {@code \/}.
     */
    public static Locator tab(Page page, String label) {
        String escaped = label.replace("/", "\\/");
        return page.getByRole(AriaRole.TAB, new Page.GetByRoleOptions().setName(Pattern.compile("^" + escaped + " \\(")));
    }

    /** Tab trạng thái chứa một nhãn trạng thái, ví dụ {@code "Đọc xong"} → {@code "Đang duyệt"}. */
    public static String tabOfStatus(String statusLabel) {
        for (Map.Entry<String, List<String>> e : TAB_STATUSES.entrySet()) {
            if (e.getValue().contains(statusLabel)) {
                return e.getKey();
            }
        }
        throw new IllegalArgumentException("Nhan trang thai la: " + statusLabel);
    }

    /**
     * Bấm sang tab {@code label} rồi chờ bảng nạp xong dữ liệu của tab đó (mọi hàng đều thuộc
     * trạng thái của tab, hoặc bảng rỗng). Với tab "Tất cả" chỉ chờ một nhịp ngắn.
     */
    public static void openTab(Page page, String label) {
        Locator t = tab(page, label);
        t.click();
        com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat(t)
                .hasAttribute("aria-selected", "true");
        List<String> allowed = TAB_STATUSES.get(label);
        if (allowed == null) {
            page.waitForTimeout(400);
            return;
        }
        // Bảng cũ có thể còn hiện thêm một nhịp sau khi bấm tab -> chờ tới khi mọi hàng khớp tab.
        for (int i = 0; i < 25; i++) {
            page.waitForTimeout(200);
            List<String> statuses = rowStatuses(page);
            if (!statuses.isEmpty() && allowed.containsAll(statuses)) {
                return;
            }
            if (statuses.isEmpty() && i >= 5) {
                return;
            }
        }
    }

    /**
     * Nhãn trạng thái của từng hàng trong bảng chính, theo thứ tự hàng — đọc dòng đầu của ô cột
     * "Trạng thái" (dòng thứ hai là tên máy). Trả về danh sách rỗng khi bảng không có cột đó.
     */
    @SuppressWarnings("unchecked")
    public static List<String> rowStatuses(Page page) {
        Locator table = mainTable(page);
        if (table.count() == 0) {
            return List.of();
        }
        Object raw = table.evaluate("""
                t => {
                  const ths = Array.from(t.querySelectorAll('thead tr:first-child th'));
                  const idx = ths.findIndex(th => (th.textContent || '').trim() === 'Trạng thái');
                  if (idx < 0) return [];
                  return Array.from(t.querySelectorAll('tbody tr')).map(tr => {
                    const td = tr.children[idx];
                    return td ? (td.innerText || '').split('\\n')[0].trim() : '';
                  });
                }""");
        return new ArrayList<>((List<String>) raw);
    }

    /**
     * Nhãn trạng thái của hàng ĐANG CHỌN ({@code aria-selected="true"}) trong bảng chính, hoặc
     * {@code null} khi không có hàng nào được chọn. Đọc thẳng DOM nên vẫn dùng được khi đang có
     * hộp thoại che bảng.
     */
    public static String selectedRowStatus(Page page) {
        List<String> statuses = rowStatuses(page);
        Object raw = mainTable(page).evaluate(
                "t => Array.from(t.querySelectorAll('tbody tr')).findIndex(tr => tr.getAttribute('aria-selected') === 'true')");
        int idx = ((Number) raw).intValue();
        return idx < 0 || idx >= statuses.size() ? null : statuses.get(idx);
    }

    /**
     * Chọn một hàng đúng trạng thái cần kiểm rồi mở PatientPanel.
     *
     * <p>Bấm sang tab chứa trạng thái đó ({@link #TAB_STATUSES}), rồi bấm hàng ĐẦU TIÊN có ô
     * "Trạng thái" đúng bằng {@code statusLabel}. Tab "Chờ chụp / Chờ đọc" trộn ca chưa chụp và ca
     * chờ đọc, tab "Đang duyệt" trộn ca đọc xong và ca đang duyệt, nên không được bấm bừa hàng đầu.
     *
     * @return {@code false} khi không có hàng nào ở trạng thái đó — test gọi tự quyết định bỏ qua.
     */
    public static boolean selectRowWithStatus(Page page, String statusLabel) {
        openTab(page, tabOfStatus(statusLabel));
        int idx = rowStatuses(page).indexOf(statusLabel);
        if (idx < 0) {
            return false;
        }
        rows(page).nth(idx).click();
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
        List<String> statuses = rowStatuses(page);
        for (int i = 0; i < statuses.size(); i++) {
            // Tab trộn nhiều trạng thái -> chỉ xét các hàng đúng trạng thái cần tìm.
            if (!statusLabel.equals(statuses.get(i))) {
                continue;
            }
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
