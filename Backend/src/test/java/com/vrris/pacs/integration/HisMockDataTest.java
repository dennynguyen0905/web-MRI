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
 * Dữ liệu giả của HIS (his-mock/his-orders.json) phải theo quy tắc đặt tên buồng/giường của danh mục RIS
 * (doc/17-quan-ly-buong-giuong.md mục 2): nếu không, mẫu demo sẽ luôn rơi vào nhánh "không ánh xạ được" và
 * che mất lỗi thật. Seed buồng/giường của V12 cũng phải chứa các buồng mà file này nhắc tới.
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
        // BN2608484 có sẵn chỉ định nội trú ở RIS (V13: buồng 202, giường 202.1, khoa Nội): HIS và RIS phải
        // cùng nơi, nếu không ca "cập nhật từ HIS" luôn báo lệch vị trí.
        HisOrderSnapshot order = gateway.findOrder("HISO2026110500011").orElseThrow();
        assertThat(order.patientCode()).isEqualTo("BN2608484");
        assertThat(order.pointOfCare()).isEqualTo("NOI");
        assertThat(order.room()).isEqualTo("202");
        assertThat(order.bed()).isEqualTo("202.1");
    }
}
