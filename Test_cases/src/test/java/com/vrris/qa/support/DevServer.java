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
 * Khoi dong dev server cua Frontend mot lan cho ca lan chay, roi tat khi JVM thoat.
 *
 * <p>Playwright ban JavaScript co san muc {@code webServer} trong {@code playwright.config.ts};
 * ban Java <b>khong co</b>, nen phai tu lam — day la khac biet lon nhat khi chuyen bo test sang
 * Java.
 *
 * <p>{@code --host 127.0.0.1} la <b>bat buoc</b>: Vite mac dinh bind vao {@code localhost}, tren
 * runner CI thuong phan giai ra IPv6 ({@code ::1}) trong khi test do o IPv4 → cho mai khong thay.
 * Loi nay da gap that tren GitHub Actions.
 */
public final class DevServer {

    public static final int PORT = Integer.getInteger("qa.port", 5174);
    public static final String BASE_URL = "http://127.0.0.1:" + PORT;

    private static final Duration STARTUP_TIMEOUT = Duration.ofSeconds(180);
    private static Process process;
    private static boolean started;

    private DevServer() {}

    /** Idempotent: goi bao nhieu lan cung chi dung mot server. */
    public static synchronized void ensureRunning() {
        if (started) {
            return;
        }
        if (isUp()) {
            // Tren may ca nhan thi dung lai server dang chay cho nhanh; tren CI bien CI duoc dat
            // nen cong luon trong, nhanh nay khong xay ra.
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
            // BAT BUOC dat tuong minh. Truoc 2026-12-09 `mock` la mac dinh nen khong can dong nay;
            // tu commit 5a52194 (`shared/api/client.ts`) mac dinh doi thanh `live`, tuc bo test se
            // goi thang backend that. O day khong co backend, khong co MySQL, khong co Docker nen
            // moi request tra 500 va CA BO TEST do — ma loi bao ra lai giong het loi giao dien.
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
