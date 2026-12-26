package com.vrris.qa.support;

import com.microsoft.playwright.Browser;
import com.microsoft.playwright.BrowserContext;
import com.microsoft.playwright.BrowserType;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.Playwright;
import com.microsoft.playwright.assertions.PlaywrightAssertions;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;

/**
 * Lớp cha cho mọi test E2E: dựng dev server, mở trình duyệt, cấp cho mỗi test một
 * {@link BrowserContext} riêng (sạch session/localStorage).
 *
 * <p>Tương đương {@code use:} trong {@code playwright.config.ts} cũ: viewport 1600x950,
 * {@code --no-sandbox}, timeout assert 10s.
 */
public abstract class BaseE2ETest {

    /**
     * Để trống thì dùng Chromium của Playwright. {@code pom.xml} mặc định trỏ tới bản cài sẵn trong
     * container ({@code /opt/pw-browsers/chromium}); máy khác truyền {@code -Dqa.chromium=} (rỗng)
     * như CI.
     */
    private static final String CHROMIUM_PATH = System.getProperty("qa.chromium", "");

    private static Playwright playwright;
    private static Browser browser;

    protected BrowserContext context;
    protected Page page;

    /** Lỗi console/pageerror gom được trong một test (hiện chưa test nào kiểm). */
    protected final List<String> consoleErrors = new ArrayList<>();

    @BeforeAll
    static void bootstrap() {
        DevServer.ensureRunning();
        PlaywrightAssertions.setDefaultAssertionTimeout(10_000);
        playwright = Playwright.create();
        BrowserType.LaunchOptions options = new BrowserType.LaunchOptions()
                .setHeadless(true)
                .setArgs(List.of("--no-sandbox", "--disable-dev-shm-usage"));
        if (!CHROMIUM_PATH.isBlank()) {
            options.setExecutablePath(Paths.get(CHROMIUM_PATH));
        }
        browser = playwright.chromium().launch(options);
    }

    @AfterAll
    static void teardown() {
        if (browser != null) {
            browser.close();
        }
        if (playwright != null) {
            playwright.close();
        }
    }

    @BeforeEach
    void openContext() {
        context = browser.newContext(new Browser.NewContextOptions()
                .setBaseURL(DevServer.BASE_URL)
                .setViewportSize(1600, 950));
        context.setDefaultTimeout(10_000);
        page = context.newPage();
        consoleErrors.clear();
        page.onConsoleMessage(m -> {
            if ("error".equals(m.type())) {
                consoleErrors.add(m.text());
            }
        });
        page.onPageError(e -> consoleErrors.add("pageerror: " + e));
    }

    @AfterEach
    void closeContext() {
        if (context != null) {
            context.close();
        }
    }

    /** Chụp ảnh vào thư mục báo cáo lỗi ({@code reports/} bị gitignore). */
    protected void shot(String name) {
        Path dir = Path.of("reports", "screenshots");
        try {
            Files.createDirectories(dir);
        } catch (Exception e) {
            return; // chụp ảnh thất bại không được làm hỏng test
        }
        page.screenshot(new Page.ScreenshotOptions().setPath(dir.resolve(name + ".png")).setFullPage(false));
    }
}
