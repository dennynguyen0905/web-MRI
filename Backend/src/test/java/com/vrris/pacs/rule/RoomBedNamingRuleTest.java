package com.vrris.pacs.rule;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Quy tac dat ma buong / giuong (doc/17-quan-ly-buong-giuong.md muc 2). */
class RoomBedNamingRuleTest {

    @Test
    void roomCode_tang_cong_so_phong_hai_chu_so() {
        assertThat(RoomBedNamingRule.roomCode(1, 3)).isEqualTo("103");
        assertThat(RoomBedNamingRule.roomCode(1, 10)).isEqualTo("110");
        assertThat(RoomBedNamingRule.roomCode(2, 1)).isEqualTo("201");
        assertThat(RoomBedNamingRule.roomCode(11, 3)).isEqualTo("1103");
        assertThat(RoomBedNamingRule.roomCode(3, 99)).isEqualTo("399");
    }

    @Test
    void roomCode_khong_nham_giua_tang_1_phong_11_va_tang_11_phong_1() {
        // Ly do bat buoc so phong viet du 2 chu so.
        assertThat(RoomBedNamingRule.roomCode(1, 11)).isEqualTo("111");
        assertThat(RoomBedNamingRule.roomCode(11, 1)).isEqualTo("1101");
        assertThat(RoomBedNamingRule.floorOf("111")).isEqualTo(1);
        assertThat(RoomBedNamingRule.floorOf("1101")).isEqualTo(11);
    }

    @Test
    void roomCode_tu_choi_tang_hoac_phong_ngoai_khoang() {
        assertThatThrownBy(() -> RoomBedNamingRule.roomCode(0, 3)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> RoomBedNamingRule.roomCode(1, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> RoomBedNamingRule.roomCode(1, 100)).isInstanceOf(IllegalArgumentException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"101", "103", "110", "199", "201", "1103", "2099"})
    void isValidRoomCode_chap_nhan_ma_dung_quy_tac(String code) {
        assertThat(RoomBedNamingRule.isValidRoomCode(code)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", " ", "P101", "p101", "100", "1", "10", "01", "0103", "103 ", " 103", "1.03", "103.2", "1000", "101a"})
    void isValidRoomCode_tu_choi_ma_sai_quy_tac(String code) {
        // "100" / "1000": so phong 00 khong ton tai (phong 01..99). "1", "10": thieu tang hoac thieu so phong.
        assertThat(RoomBedNamingRule.isValidRoomCode(code)).isFalse();
    }

    @Test
    void isValidRoomCode_tu_choi_null() {
        assertThat(RoomBedNamingRule.isValidRoomCode(null)).isFalse();
    }

    @Test
    void bedCode_them_hau_to_so_giuong() {
        assertThat(RoomBedNamingRule.bedCode("103", 2)).isEqualTo("103.2");
        assertThat(RoomBedNamingRule.bedCode("103", 10)).isEqualTo("103.10");
        assertThat(RoomBedNamingRule.bedCode("1103", 1)).isEqualTo("1103.1");
    }

    @Test
    void bedCode_tu_choi_ma_buong_sai_hoac_so_giuong_khong_duong() {
        assertThatThrownBy(() -> RoomBedNamingRule.bedCode("P101", 1)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> RoomBedNamingRule.bedCode("103", 0)).isInstanceOf(IllegalArgumentException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"103.1", "103.2", "103.10", "201.12", "1103.1"})
    void isValidBedCode_chap_nhan_ma_dung_quy_tac(String code) {
        assertThat(RoomBedNamingRule.isValidBedCode(code)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "103", "103.", "103.0", "103.01", ".2", "103.2.1", "P101.1", "100.1", "103,2", "103 .2", "3", "103.a"})
    void isValidBedCode_tu_choi_ma_sai_quy_tac(String code) {
        assertThat(RoomBedNamingRule.isValidBedCode(code)).isFalse();
    }

    @Test
    void roomCodeOfBed_va_bedNoOf_tach_dung_hai_phan() {
        assertThat(RoomBedNamingRule.roomCodeOfBed("103.10")).contains("103");
        assertThat(RoomBedNamingRule.bedNoOf("103.10")).contains(10);
        assertThat(RoomBedNamingRule.roomCodeOfBed("1103.2")).contains("1103");
        assertThat(RoomBedNamingRule.roomCodeOfBed("abc")).isEmpty();
        assertThat(RoomBedNamingRule.bedNoOf(null)).isEmpty();
    }

    @Test
    void bedBelongsToRoom_so_khop_theo_ma_buong() {
        assertThat(RoomBedNamingRule.bedBelongsToRoom("103.2", "103")).isTrue();
        assertThat(RoomBedNamingRule.bedBelongsToRoom("103.2", "104")).isFalse();
        // 11 va 1 khong duoc nham: giuong cua buong 1103 khong thuoc buong 103.
        assertThat(RoomBedNamingRule.bedBelongsToRoom("1103.2", "103")).isFalse();
        assertThat(RoomBedNamingRule.bedBelongsToRoom("103.2", "P103")).isFalse();
    }

    @Test
    void isValidBedCode_tu_choi_null() {
        assertThat(RoomBedNamingRule.isValidBedCode(null)).isFalse();
    }

    @Test
    void floorOf_tu_choi_ma_buong_sai_quy_tac() {
        assertThatThrownBy(() -> RoomBedNamingRule.floorOf("P101"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("P101");
        assertThatThrownBy(() -> RoomBedNamingRule.floorOf("100"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> RoomBedNamingRule.floorOf(null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void roomCodeOfBed_null_va_bedNoOf_ma_sai_deu_tra_rong() {
        assertThat(RoomBedNamingRule.roomCodeOfBed(null)).isEmpty();
        assertThat(RoomBedNamingRule.bedNoOf("abc")).isEmpty();
        assertThat(RoomBedNamingRule.bedNoOf("103.0")).isEmpty();
        assertThat(RoomBedNamingRule.bedNoOf("103")).isEmpty();
    }
}
