package com.vrris.pacs.integration;

import com.vrris.pacs.enums.PatientClass;
import com.vrris.pacs.integration.HisGateway.HisOrderSnapshot;
import com.vrris.pacs.integration.impl.JsonFileHisGateway;
import com.vrris.pacs.rule.RoomBedNamingRule;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.DefaultResourceLoader;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Du lieu gia cua HIS (his-mock/his-orders.json) phai theo quy tac dat ten buong/giuong cua danh muc RIS
 * (doc/17-quan-ly-buong-giuong.md muc 2): neu khong, mau demo se luon roi vao nhanh "khong anh xa duoc" va
 * che mat loi that. Seed buong/giuong cua V12 cung phai chua cac buong ma file nay nhac toi.
 */
class HisMockDataTest {

    private static final List<String> HIS_ORDER_IDS = List.of(
            "HISO2026110500007", "HISO2026110500008", "HISO2026110500009", "HISO2026110500011",
            "HISO2026110500012", "HISO2026110500013", "HISO2026110500014");

    private final HisGateway gateway = new JsonFileHisGateway(
            new DefaultResourceLoader(), "classpath:his-mock/his-orders.json");

    @Test
    void moi_ban_ghi_noi_tru_co_khoa_buong_giuong_theo_quy_tac_va_ngoai_tru_khong_co_vi_tri() {
        for (String id : HIS_ORDER_IDS) {
            HisOrderSnapshot order = gateway.findOrder(id).orElseThrow(() -> new AssertionError("thieu " + id));
            if (PatientClass.INPATIENT.name().equals(order.patientClass())) {
                assertThat(order.pointOfCare()).as("%s: khoa PV1-3", id).isNotBlank();
                assertThat(RoomBedNamingRule.isValidRoomCode(order.room())).as("%s: buong %s", id, order.room()).isTrue();
                assertThat(RoomBedNamingRule.isValidBedCode(order.bed())).as("%s: giuong %s", id, order.bed()).isTrue();
                assertThat(RoomBedNamingRule.bedBelongsToRoom(order.bed(), order.room()))
                        .as("%s: %s thuoc %s", id, order.bed(), order.room()).isTrue();
            } else {
                assertThat(order.room()).as("%s: ngoai tru khong co buong", id).isNull();
                assertThat(order.bed()).as("%s: ngoai tru khong co giuong", id).isNull();
            }
        }
    }

    @Test
    void ca_noi_tru_cua_his_khop_dung_vi_tri_trong_seed_ris() {
        // BN2608484 co san chi dinh noi tru o RIS (V7 + V12: buong 202, giuong 202.1, khoa Noi): HIS va RIS phai
        // cung noi, neu khong ca "cap nhat tu HIS" luon bao lech vi tri.
        HisOrderSnapshot order = gateway.findOrder("HISO2026110500011").orElseThrow();
        assertThat(order.patientCode()).isEqualTo("BN2608484");
        assertThat(order.pointOfCare()).isEqualTo("NOI");
        assertThat(order.room()).isEqualTo("202");
        assertThat(order.bed()).isEqualTo("202.1");
    }
}
