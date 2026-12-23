package com.vrris.pacs.rule;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class WardTreeRuleTest {

    private static final List<WardTreeRule.WardInput> WARDS = List.of(
            new WardTreeRule.WardInput(6, "CC", "Cấp cứu"),
            new WardTreeRule.WardInput(7, "NOI", "Nội tổng hợp"),
            new WardTreeRule.WardInput(8, "NGOAI", "Ngoại tổng hợp"));
    private static final List<WardTreeRule.RoomInput> ROOMS = List.of(
            new WardTreeRule.RoomInput(1, "101", 1, 6, true),
            new WardTreeRule.RoomInput(4, "201", 2, 7, false));
    private static final List<WardTreeRule.BedInput> BEDS = List.of(
            new WardTreeRule.BedInput(11, 1, "101.1", 1, true),
            new WardTreeRule.BedInput(12, 1, "101.2", 1 + 1, true),
            new WardTreeRule.BedInput(41, 4, "201.1", 1, false));

    @Test
    void dung_cay_khoa_buong_giuong_va_dem_giuong_co_nguoi() {
        List<WardTreeRule.WardNode> tree = WardTreeRule.build(WARDS, ROOMS, BEDS, Map.of(), List.of());

        assertThat(tree).extracting(WardTreeRule.WardNode::code).containsExactly("CC", "NOI", "NGOAI");
        WardTreeRule.WardNode cc = tree.get(0);
        assertThat(cc.roomCount()).isEqualTo(1);
        assertThat(cc.bedCount()).isEqualTo(2);
        assertThat(cc.occupiedBedCount()).isEqualTo(2);
        assertThat(cc.rooms().get(0).full()).isTrue();
        assertThat(cc.rooms().get(0).beds()).extracting(WardTreeRule.BedNode::code).containsExactly("101.1", "101.2");
        // Khoa chưa có buồng vẫn có mặt, rỗng.
        assertThat(tree.get(2).rooms()).isEmpty();
        assertThat(tree.get(2).bedCount()).isZero();
        assertThat(tree.get(2).studyCount()).isZero();
    }

    @Test
    void dem_ca_theo_vi_tri_tren_phieu_va_vi_tri_dang_nam() {
        List<WardTreeRule.StudyLocation> studies = List.of(
                // Phiếu khoa CC, không ghi buồng.
                new WardTreeRule.StudyLocation(100L, 6L, null, null),
                // Phiếu khoa NỘI ghi 201 / 201.1, bệnh nhân 200 đã chuyển sang 101.2.
                new WardTreeRule.StudyLocation(200L, 7L, "201", "201.1"),
                // Bệnh nhân chưa biết (null) và khoa không phải khoa lâm sàng.
                new WardTreeRule.StudyLocation(null, 1L, null, null));
        Map<Long, Long> lying = Map.of(200L, 12L);

        List<WardTreeRule.WardNode> tree = WardTreeRule.build(WARDS, ROOMS, BEDS, lying, studies);

        WardTreeRule.WardNode cc = tree.get(0);
        assertThat(cc.studyCount()).isEqualTo(2);
        assertThat(cc.rooms().get(0).studyCount()).isEqualTo(1);
        assertThat(cc.rooms().get(0).beds().get(0).studyCount()).isZero();
        assertThat(cc.rooms().get(0).beds().get(1).studyCount()).isEqualTo(1);

        WardTreeRule.WardNode noi = tree.get(1);
        assertThat(noi.studyCount()).isEqualTo(1);
        assertThat(noi.rooms().get(0).studyCount()).isEqualTo(1);
        assertThat(noi.rooms().get(0).beds().get(0).studyCount()).isEqualTo(1);
    }

    @Test
    void giuong_dang_nam_khong_con_trong_danh_muc_thi_khong_tinh_vao_buong_khoa() {
        List<WardTreeRule.StudyLocation> studies = List.of(new WardTreeRule.StudyLocation(300L, 1L, null, null));
        // Giường 999 không có trong danh mục đang dùng (đã ngừng dùng).
        List<WardTreeRule.WardNode> tree = WardTreeRule.build(WARDS, ROOMS, BEDS, Map.of(300L, 999L), studies);

        assertThat(tree).allSatisfy(w -> assertThat(w.studyCount()).isZero());
    }

    @Test
    void khong_co_khoa_thi_tra_rong() {
        assertThat(WardTreeRule.build(List.of(), ROOMS, BEDS, Map.of(), List.of())).isEmpty();
    }
}
