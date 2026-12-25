package com.vrris.pacs.integration;

import com.sun.net.httpserver.HttpServer;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.integration.impl.HttpNeuroViewGateway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Chạy với máy chủ HTTP giả, không cần NeuroView thật. */
class HttpNeuroViewGatewayTest {

    private HttpServer server;
    private volatile int status = 200;
    private volatile String body = "{}";

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/api/ai-san-sang", exchange -> {
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private NeuroViewGateway gateway() {
        return new HttpNeuroViewGateway("http://127.0.0.1:" + server.getAddress().getPort() + "/");
    }

    @Test
    void doc_du_trang_thai_khi_dich_vu_ranh() {
        body = """
                {"sanSang":true,"dangChay":null,"thietBi":"cuda","tenThietBi":"GPU 16 GB, 8 luồng","vramGb":16.0}""";
        assertThat(gateway().fetchStatus())
                .isEqualTo(new NeuroViewGateway.Status(true, null, "cuda", "GPU 16 GB, 8 luồng", 16.0));
    }

    @Test
    void dang_chay_va_thieu_thong_tin_phan_cung() {
        body = "{\"sanSang\":false,\"dangChay\":\"ai_1\"}";
        assertThat(gateway().fetchStatus()).isEqualTo(new NeuroViewGateway.Status(false, "ai_1", null, null, null));
    }

    @Test
    void ma_loi_hoac_du_lieu_la_thi_bao_khong_ket_noi_duoc() {
        status = 503;
        assertUnavailable();
        status = 200;
        body = "{\"khac\":1}";
        assertUnavailable();
        body = "<html>";
        assertUnavailable();
    }

    @Test
    void dich_vu_tat_thi_bao_khong_ket_noi_duoc() {
        NeuroViewGateway gateway = gateway();
        server.stop(0);
        assertThatThrownBy(gateway::fetchStatus).isInstanceOfSatisfying(ApiException.class,
                ex -> assertThat(ex.getCode()).isEqualTo("NEUROVIEW_UNAVAILABLE"));
    }

    private void assertUnavailable() {
        assertThatThrownBy(() -> gateway().fetchStatus()).isInstanceOfSatisfying(ApiException.class, ex -> {
            assertThat(ex.getStatus()).isEqualTo(HttpStatus.BAD_GATEWAY);
            assertThat(ex.getCode()).isEqualTo("NEUROVIEW_UNAVAILABLE");
        });
    }
}
