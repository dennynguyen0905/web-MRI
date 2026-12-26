package com.vrris.qa.support;

import java.io.File;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Khởi động dev server của Frontend một lần cho cả lần chạy, rồi tắt khi JVM thoát.
 *
 * <p>Playwright bản JavaScript có sẵn mục {@code webServer} trong {@code playwright.config.ts};
 * bản Java <b>không có</b>, nên phải tự làm — đây là khác biệt lớn nhất khi chuyển bộ test sang
 * Java.
 *
 * <p>{@code --host 127.0.0.1} được đặt tường minh: Vite mặc định bind vào {@code localhost}, trên
 * runner CI thường phân giải ra IPv6 ({@code ::1}) trong khi test dò ở IPv4 → chờ mãi không thấy.
 * Lỗi này đã gặp thật trên GitHub Actions. ({@code vite.config.ts} hiện đặt
 * {@code server.host = '0.0.0.0'}; cờ này ghi đè, chỉ nghe loopback.)
 */
public final class DevServer {

    public static final int PORT = Integer.getInteger("qa.port", 5174);
    public static final String BASE_URL = "http://127.0.0.1:" + PORT;

    private static final Duration STARTUP_TIMEOUT = Duration.ofSeconds(180);
    private static Process process;
    private static boolean started;

    private DevServer() {}

    /** Idempotent: gọi bao nhiêu lần cũng chỉ dựng một server. */
    public static synchronized void ensureRunning() {
        if (started) {
            return;
        }
        if (isUp()) {
            // Trên máy cá nhân thì dùng lại server đang chạy cho nhanh; trên CI (máy sạch) cổng
            // luôn trống nên nhánh này không xảy ra.
            System.out.println("[DevServer] Dung lai server co san tai " + BASE_URL);
            started = true;
            return;
        }
        start();
        waitUntilUp();
        started = true;
    }

    private static void start() {
        Path frontend = Path.of("..", "Frontend").toAbsolutePath().normalize();
        if (!frontend.toFile().isDirectory()) {
            throw new IllegalStateException("Khong thay thu muc Frontend tai " + frontend);
        }
        boolean windows = System.getProperty("os.name", "").toLowerCase().contains("win");
        List<String> cmd = List.of(
                windows ? "npm.cmd" : "npm", "run", "dev", "--",
                "--port", String.valueOf(PORT), "--strictPort", "--host", "127.0.0.1");
        try {
            ProcessBuilder builder = new ProcessBuilder(cmd)
                    .directory(frontend.toFile())
                    .redirectErrorStream(true)
                    .redirectOutput(new File("target/vite-dev-server.log"));
            // BẮT BUỘC đặt tường minh. Trước 2026-12-09 `mock` là mặc định nên không cần dòng này;
            // từ commit 5a52194 (`shared/api/client.ts`) mặc định đổi thành `live`, tức bộ test sẽ
            // gọi thẳng backend thật. Ở đây không có backend, không có MySQL, không có Docker nên
            // mọi request trả 500 và CẢ BỘ TEST đỏ — mà lỗi báo ra lại giống hệt lỗi giao diện.
            builder.environment().put("VITE_API_MODE", "mock");
            process = builder.start();
        } catch (IOException e) {
            throw new IllegalStateException("Khong chay duoc `npm run dev` trong " + frontend, e);
        }
        Runtime.getRuntime().addShutdownHook(new Thread(DevServer::stop));
    }

    private static void waitUntilUp() {
        Instant deadline = Instant.now().plus(STARTUP_TIMEOUT);
        while (Instant.now().isBefore(deadline)) {
            if (isUp()) {
                System.out.println("[DevServer] San sang tai " + BASE_URL);
                return;
            }
            if (process != null && !process.isAlive()) {
                throw new IllegalStateException(
                        "Dev server tat ngay khi khoi dong — xem target/vite-dev-server.log");
            }
            sleep(500);
        }
        throw new IllegalStateException(
                "Dev server khong len sau " + STARTUP_TIMEOUT.toSeconds() + "s — xem target/vite-dev-server.log");
    }

    private static boolean isUp() {
        try {
            HttpURLConnection c = (HttpURLConnection) URI.create(BASE_URL + "/").toURL().openConnection();
            c.setConnectTimeout(1000);
            c.setReadTimeout(2000);
            c.setRequestMethod("GET");
            int code = c.getResponseCode();
            c.disconnect();
            return code > 0 && code < 500;
        } catch (IOException e) {
            return false;
        }
    }

    private static void stop() {
        if (process == null) {
            return;
        }
        process.descendants().forEach(ProcessHandle::destroy);
        process.destroy();
        try {
            if (!process.waitFor(10, java.util.concurrent.TimeUnit.SECONDS)) {
                process.descendants().forEach(ProcessHandle::destroyForcibly);
                process.destroyForcibly();
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
