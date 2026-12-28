package com.vrris.qa.e2e;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.options.AriaRole;
import com.vrris.qa.support.Accounts;
import com.vrris.qa.support.BaseE2ETest;
import com.vrris.qa.support.Worklist;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * TC-16 ({@code doc/12} mục 3.1): worklist phải đếm đủ 7 nhóm trạng thái, kể cả {@code CANCELLED},
 * để ca đã hủy vẫn tra cứu được chứ không biến mất khỏi giao diện.
 *
 * <p><b>Nguồn gốc:</b> đây là bản Java của {@code unit/status.spec.ts} cũ. Bản TypeScript đó gọi
 * thẳng vào {@code Frontend/src/shared/lib/status.ts} — không gọi được từ Java — nên mọi khẳng
 * định ở đây được diễn đạt lại ở <b>tầng giao diện</b>: cái mà người dùng thật nhìn thấy. Không
 * bỏ khẳng định nào; chỉ đổi chỗ kiểm.
 *
 * <p>LƯU Ý VỀ TÀI LIỆU: {@code doc/12} phiên bản 0.1 (2026-11-05) ghi TC-16 bị chặn vì "Frontend
 * chưa có CANCELLED trong src/lib/types.ts". Điều này ĐÃ LỖI THỜI — từ 2026-11-12 Frontend có đủ
 * 7 giá trị. Test dưới đây chốt lại điều đó.
 */
@DisplayName("TC-16: du 7 nhom trang thai")
class StatusLabelTest extends BaseE2ETest {

    /** Nhãn tiếng Việt của đủ 7 trạng thái, đúng thứ tự vòng đời. */
    private static final List<String> ALL_LABELS = List.of(
            "Chờ thực hiện", "Chưa đọc", "Đang đọc", "Đọc xong", "Đang duyệt", "Duyệt xong", "Đã hủy");

    @Test
    @DisplayName("4 tab trang thai phu du 7 trang thai, khong trung nhau, nhan tieng Viet khong rong")
    void statusTabsCoverSevenStatuses() {
        List<String> flat = new ArrayList<>();
        Worklist.TAB_STATUSES.values().forEach(flat::addAll);
        assertEquals(7, flat.size(), "4 tab cong lai phai co dung 7 trang thai");
        assertEquals(new HashSet<>(ALL_LABELS), new HashSet<>(flat),
                "4 tab phai phu dung 7 trang thai, khong trung nhau");

        Worklist.login(page, Accounts.TECHNICIAN.username());
        for (String label : Worklist.TAB_STATUSES.keySet()) {
            assertThat(Worklist.tab(page, label)).isVisible();
        }
        shot("tc16-5-tab-trang-thai");
    }

    @Test
    @DisplayName("CANCELLED ton tai va co tab \"Đã hủy\" (chot lai dong lo thoi cua doc/12)")
    void cancelledStatusExists() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertThat(Worklist.tab(page, "Đã hủy")).isVisible();
    }

    @Test
    @DisplayName("tab \"Đã hủy\" giam do noi bat: data-variant=muted, dung cuoi, chon thi khong dung mau brand")
    void cancelledTabIsMuted() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Locator cancelled = Worklist.tab(page, "Đã hủy");
        assertThat(cancelled).hasAttribute("data-variant", "muted");
        for (String label : List.of("Tất cả", "Chờ chụp / Chờ đọc", "Đang duyệt", "Duyệt xong")) {
            assertThat(Worklist.tab(page, label)).hasAttribute("data-variant", "default");
        }
        // Đứng cuối thanh tab.
        assertThat(page.getByRole(AriaRole.TABLIST).getByRole(AriaRole.TAB).last())
                .hasAttribute("data-variant", "muted");

        // Khi chọn: nền của "Đã hủy" phải khác nền tab thường đang chọn (màu brand).
        Worklist.openTab(page, "Duyệt xong");
        String brandBg = (String) Worklist.tab(page, "Duyệt xong").evaluate("el => getComputedStyle(el).backgroundColor");
        Worklist.openTab(page, "Đã hủy");
        String mutedBg = (String) cancelled.evaluate("el => getComputedStyle(el).backgroundColor");
        assertTrue(!brandBg.equals(mutedBg),
                "tab Đã hủy dang chon khong duoc dung nen brand nhu tab thuong, cung la " + mutedBg);
        // Chữ nhỏ hơn tab thường.
        double mutedFont = ((Number) cancelled.evaluate("el => parseFloat(getComputedStyle(el).fontSize)")).doubleValue();
        double normalFont = ((Number) Worklist.tab(page, "Duyệt xong")
                .evaluate("el => parseFloat(getComputedStyle(el).fontSize)")).doubleValue();
        assertTrue(mutedFont < normalFont, "chu tab Đã hủy phai nho hon tab thuong");
        shot("tc16-tab-da-huy-giam-noi-bat");
    }

    @Test
    @DisplayName("ca da huy van tra cuu duoc, khong bien mat khoi worklist")
    void cancelledStudyStillListed() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        assertTrue(Worklist.selectRowWithStatus(page, "Đã hủy"),
                "Seed phai co it nhat mot ca o trang thai Đã hủy (study id 10)");
        assertThat(Worklist.mainTable(page)).containsText("Đã hủy");
        shot("tc16-ca-da-huy-van-tra-cuu-duoc");
    }

    @Test
    @DisplayName("moi tab trang thai chi chua ca thuoc trang thai cua tab, \"Tất cả\" chua du")
    void rowsInEachTabBelongToThatTab() {
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Set<String> seen = new HashSet<>();
        for (var e : Worklist.TAB_STATUSES.entrySet()) {
            Worklist.openTab(page, e.getKey());
            List<String> statuses = Worklist.rowStatuses(page);
            assertTrue(!statuses.isEmpty(), "tab \"" + e.getKey() + "\" phai co du lieu seed");
            for (String st : statuses) {
                assertTrue(e.getValue().contains(st),
                        "tab \"" + e.getKey() + "\" khong duoc chua ca o trang thai \"" + st + "\"");
            }
            seen.addAll(statuses);
        }
        // Tab "Chờ chụp / Chờ đọc" gộp cả ca chưa chụp lẫn ca chờ đọc.
        assertTrue(seen.contains("Chờ thực hiện") && seen.contains("Chưa đọc"),
                "tab Chờ chụp / Chờ đọc phai co ca Chờ thực hiện va Chưa đọc, thay: " + seen);

        Worklist.openTab(page, "Tất cả");
        assertThat(Worklist.column(page, "Trạng thái")).isVisible();
    }

    @Test
    @DisplayName("READING va READ cung hinh chot tron, phan biet bang mau (co chu y)")
    void readingAndReadShareShapeButDifferInColour() {
        // Không phải lỗi: 6 hình cho 7 trạng thái. Hai trạng thái "đang đọc"/"đọc xong" cùng là
        // chấm tròn, khác màu. Chốt lại để ai đổi hình thì biết mình đang đổi quy ước hiển thị.
        // Từ 2026-12-26 "Đang đọc" nằm ở tab "Chờ chụp / Chờ đọc", "Đọc xong" ở tab "Đang duyệt"
        // -> mở tab "Tất cả" để thấy cả hai trên cùng một bảng.
        Worklist.login(page, Accounts.TECHNICIAN.username());
        Worklist.openTab(page, "Tất cả");
        page.waitForTimeout(600);

        String reading = chipColour("Đang đọc");
        String read = chipColour("Đọc xong");
        assertTrue(reading != null && !reading.isBlank(), "Khong doc duoc mau chot \"Đang đọc\"");
        assertTrue(read != null && !read.isBlank(), "Khong doc duoc mau chot \"Đọc xong\"");
        assertTrue(!reading.equals(read),
                "\"Đang đọc\" va \"Đọc xong\" cung hinh chot tron nen BAT BUOC phai khac mau, "
                        + "dang cung la " + reading);
    }

    /**
     * Màu thực tế của chấm trạng thái trong bảng chính.
     *
     * <p>{@code StatusChip} là một {@code <span>} có {@code style="color: …"} bọc cả hình chấm
     * lẫn nhãn chữ, nên màu lấy ở chính thẻ {@code span} đó.
     */
    private String chipColour(String label) {
        return (String) Worklist.mainTable(page)
                .getByText(label, new Locator.GetByTextOptions().setExact(true))
                .first()
                .evaluate("el => getComputedStyle(el).color");
    }
}
