package com.vrris.pacs.rule;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Buồng còn chỗ hay hết chỗ (doc/17-quan-ly-buong-giuong.md mục 3.1). */
class RoomOccupancyRuleTest {

    @Test
    void isFull_dung_khi_moi_giuong_dang_dung_deu_co_nguoi() {
        assertThat(RoomOccupancyRule.isFull(4, 4)).isTrue();
        assertThat(RoomOccupancyRule.isFull(1, 1)).isTrue();
    }

    @Test
    void isFull_sai_khi_con_it_nhat_mot_giuong_trong() {
        assertThat(RoomOccupancyRule.isFull(4, 3)).isFalse();
        assertThat(RoomOccupancyRule.isFull(4, 0)).isFalse();
    }

    @Test
    void isFull_buong_khong_co_giuong_dang_dung_khong_phai_het_cho() {
        // Không có chỗ để xếp nhưng cũng không được báo "đầy": tránh nhầm với buồng đầy thật.
        assertThat(RoomOccupancyRule.isFull(0, 0)).isFalse();
    }

    @Test
    void isFull_tu_choi_so_lieu_vo_ly() {
        assertThatThrownBy(() -> RoomOccupancyRule.isFull(-1, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> RoomOccupancyRule.isFull(2, -1)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> RoomOccupancyRule.isFull(2, 3)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void freeBeds_dem_giuong_con_trong() {
        assertThat(RoomOccupancyRule.freeBeds(4, 1)).isEqualTo(3);
        assertThat(RoomOccupancyRule.freeBeds(4, 4)).isZero();
        assertThat(RoomOccupancyRule.freeBeds(0, 0)).isZero();
    }
}
