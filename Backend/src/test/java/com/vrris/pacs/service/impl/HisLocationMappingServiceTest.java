package com.vrris.pacs.service.impl;

import com.vrris.pacs.enums.DepartmentType;
import com.vrris.pacs.enums.HisLocationWarning;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Room;
import com.vrris.pacs.service.HisLocationMappingService;
import com.vrris.pacs.service.HisLocationMappingService.ResolvedLocation;
import com.vrris.pacs.support.AbstractBedIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Anh xa PV1-3 (khoa ^ buong ^ giuong) cua HIS sang danh muc RIS (doc/17-quan-ly-buong-giuong.md muc 6).
 */
class HisLocationMappingServiceTest extends AbstractBedIntegrationTest {

    @Autowired
    private HisLocationMappingService mapping;

    private Department noi;
    private Department ngoai;

    @BeforeEach
    void seed() {
        noi = saveDepartment("NOI");
        ngoai = saveDepartment("NGOAI");
        saveRoom(noi.getId(), "201", 3);
        saveRoom(noi.getId(), "202", 2);
        saveRoom(ngoai.getId(), "301", 2);
    }

    @Test
    void day_du_va_khop_thi_tra_khoa_buong_giuong_khong_canh_bao() {
        ResolvedLocation r = mapping.resolve("NOI", "201", "201.2");

        assertThat(r.departmentId()).isEqualTo(noi.getId());
        assertThat(r.room()).isEqualTo("201");
        assertThat(r.bed()).isEqualTo("201.2");
        assertThat(r.hasLocation()).isTrue();
        assertThat(r.warnings()).isEmpty();
    }

    @Test
    void ma_khoa_khong_phan_biet_hoa_thuong_va_bo_khoang_trang() {
        assertThat(mapping.resolve(" noi ", " 201 ", " 201.2 ").departmentId()).isEqualTo(noi.getId());
    }

    @Test
    void thanh_phan_1_de_trong_thi_suy_khoa_tu_buong() {
        ResolvedLocation r = mapping.resolve(null, "202", "202.1");

        assertThat(r.departmentId()).isEqualTo(noi.getId());
        assertThat(r.hasLocation()).isTrue();
        assertThat(r.warnings()).isEmpty();
    }

    @Test
    void khoa_theo_thanh_phan_1_khong_co_trong_danh_muc_thi_suy_tu_buong_va_canh_bao() {
        ResolvedLocation r = mapping.resolve("KHOA_LA", "201", "201.1");

        assertThat(r.departmentId()).isEqualTo(noi.getId());
        assertThat(r.hasLocation()).isTrue();
        assertThat(r.warnings()).containsExactly(HisLocationWarning.POINT_OF_CARE_UNKNOWN);
    }

    @Test
    void nhom_va_khoa_ngung_dung_khong_duoc_coi_la_khoa_chi_dinh() {
        Department nhom = new Department();
        nhom.setCode("NHOM_X");
        nhom.setName("Nhom X");
        nhom.setType(DepartmentType.NHOM);
        nhom.setParentId(noi.getId());
        nhom.setSortOrder(1);
        nhom.setIsActive(true);
        departmentDao.save(nhom);
        Department tat = saveDepartment("DA_TAT");
        tat.setIsActive(false);
        departmentDao.save(tat);

        assertThat(mapping.resolve("NHOM_X", null, null).departmentId()).isNull();
        assertThat(mapping.resolve("DA_TAT", null, null).warnings())
                .containsExactly(HisLocationWarning.POINT_OF_CARE_UNKNOWN, HisLocationWarning.DEPARTMENT_UNRESOLVED);
    }

    @Test
    void ma_kieu_cu_sai_quy_tac_bi_bo_ca_buong_lan_giuong_nhung_van_giu_khoa() {
        // Dung chuoi cua du lieu gia HIS truoc 2026-12-04.
        ResolvedLocation r = mapping.resolve("NGOAI", "A305", "12");

        assertThat(r.departmentId()).isEqualTo(ngoai.getId());
        assertThat(r.room()).isNull();
        assertThat(r.bed()).isNull();
        assertThat(r.warnings()).containsExactly(HisLocationWarning.ROOM_CODE_INVALID, HisLocationWarning.BED_CODE_INVALID);
    }

    @Test
    void buong_dung_quy_tac_nhung_khong_co_trong_danh_muc_chi_canh_bao_mot_lan() {
        ResolvedLocation r = mapping.resolve("NOI", "299", "299.1");

        assertThat(r.departmentId()).isEqualTo(noi.getId());
        assertThat(r.hasLocation()).isFalse();
        assertThat(r.warnings()).containsExactly(HisLocationWarning.ROOM_NOT_FOUND);
    }

    @Test
    void buong_da_ngung_dung_khong_anh_xa_duoc() {
        Room room = roomDao.findByCode("202").orElseThrow();
        room.setIsActive(false);
        roomDao.save(room);

        ResolvedLocation r = mapping.resolve("NOI", "202", "202.1");

        assertThat(r.hasLocation()).isFalse();
        assertThat(r.warnings()).containsExactly(HisLocationWarning.ROOM_NOT_FOUND);
    }

    @Test
    void giuong_khong_thuoc_buong_hoac_khong_co_trong_danh_muc_bi_bo_ca_hai() {
        ResolvedLocation other = mapping.resolve("NOI", "201", "202.1");
        assertThat(other.hasLocation()).isFalse();
        assertThat(other.departmentId()).isEqualTo(noi.getId());
        assertThat(other.warnings()).containsExactly(HisLocationWarning.BED_NOT_IN_ROOM);

        ResolvedLocation missing = mapping.resolve("NOI", "201", "201.9");
        assertThat(missing.hasLocation()).isFalse();
        assertThat(missing.warnings()).containsExactly(HisLocationWarning.BED_NOT_FOUND);
    }

    @Test
    void chi_co_giuong_khong_co_buong_hoac_chi_co_buong_khong_co_giuong() {
        ResolvedLocation bedOnly = mapping.resolve("NOI", null, "201.1");
        assertThat(bedOnly.hasLocation()).isFalse();
        assertThat(bedOnly.departmentId()).isEqualTo(noi.getId());
        assertThat(bedOnly.warnings()).containsExactly(HisLocationWarning.BED_WITHOUT_ROOM);

        ResolvedLocation roomOnly = mapping.resolve(null, "201", "  ");
        assertThat(roomOnly.hasLocation()).isFalse();
        assertThat(roomOnly.departmentId()).isEqualTo(noi.getId()); // khoa van suy duoc tu buong
        assertThat(roomOnly.warnings()).containsExactly(HisLocationWarning.ROOM_WITHOUT_BED);
    }

    @Test
    void khoa_theo_thanh_phan_1_khac_khoa_quan_ly_buong_thi_lay_khoa_cua_HIS_va_bo_vi_tri() {
        ResolvedLocation r = mapping.resolve("NGOAI", "201", "201.1");

        assertThat(r.departmentId()).isEqualTo(ngoai.getId());
        assertThat(r.hasLocation()).isFalse();
        assertThat(r.warnings()).containsExactly(HisLocationWarning.DEPARTMENT_ROOM_MISMATCH);
    }

    @Test
    void khong_co_gi_de_suy_ra_khoa_thi_tra_null_kem_canh_bao() {
        ResolvedLocation r = mapping.resolve(null, null, null);

        assertThat(r.departmentId()).isNull();
        assertThat(r.hasLocation()).isFalse();
        assertThat(r.warnings()).containsExactly(HisLocationWarning.DEPARTMENT_UNRESOLVED);
        assertThat(mapping.resolve("", " ", "").warnings()).containsExactly(HisLocationWarning.DEPARTMENT_UNRESOLVED);
    }
}
