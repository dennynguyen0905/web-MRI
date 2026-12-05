package com.vrris.pacs.hibernateDao;

import com.vrris.pacs.model.Bed;
import com.vrris.pacs.model.BedAssignment;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Room;
import com.vrris.pacs.support.AbstractBedIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Test tang DAO + rang buoc schema V11 tren MySQL 8 that: thu tu danh sach, loc theo khoa / con cho,
 * CHECK quy tac dat ten, UNIQUE "mot giuong / mot benh nhan chi co mot dot dang nam".
 */
class RoomBedDaoTest extends AbstractBedIntegrationTest {

    private Department noi;
    private Department ngoai;
    private Patient patientA;
    private Patient patientB;

    @BeforeEach
    void seed() {
        noi = saveDepartment("NOI");
        ngoai = saveDepartment("NGOAI");
        patientA = savePatient("TEST0001");
        patientB = savePatient("TEST0002");
    }

    @Test
    void findActive_sap_theo_tang_roi_ma_va_loc_theo_khoa() {
        saveRoom(noi.getId(), "1103", 1);   // tang 11 - phai dung SAU tang 2 du "1103" < "201" theo chuoi
        saveRoom(noi.getId(), "201", 1);
        saveRoom(noi.getId(), "110", 1);    // tang 1 phong 10
        saveRoom(ngoai.getId(), "301", 1);

        List<Room> all = roomDao.findActive(null, false);
        assertThat(all).extracting(Room::getCode).containsExactly("110", "201", "301", "1103");

        assertThat(roomDao.findActive(noi.getId(), false)).extracting(Room::getCode)
                .containsExactly("110", "201", "1103");
        assertThat(roomDao.findActive(ngoai.getId(), false)).extracting(Room::getCode).containsExactly("301");
    }

    @Test
    void findActive_bo_qua_buong_ngung_dung_va_chi_lay_buong_con_cho_khi_duoc_yeu_cau() {
        Room open = saveRoom(noi.getId(), "201", 2);
        Room full = saveRoom(noi.getId(), "202", 2);
        Room off = saveRoom(noi.getId(), "203", 2);
        jdbcTemplate.update("UPDATE room SET is_full = 1 WHERE id = ?", full.getId());
        jdbcTemplate.update("UPDATE room SET is_active = 0 WHERE id = ?", off.getId());
        flushAndClear();

        assertThat(roomDao.findActive(noi.getId(), false)).extracting(Room::getCode)
                .containsExactly(open.getCode(), full.getCode());
        assertThat(roomDao.findActive(noi.getId(), true)).extracting(Room::getCode)
                .containsExactly(open.getCode());
    }

    @Test
    void findActiveByRoomId_sap_theo_so_giuong_so_hoc_khong_theo_chuoi() {
        Room room = saveRoom(noi.getId(), "201", 10);

        assertThat(bedDao.findActiveByRoomId(room.getId(), false)).extracting(Bed::getCode)
                .containsExactly("201.1", "201.2", "201.3", "201.4", "201.5", "201.6", "201.7", "201.8", "201.9", "201.10");
    }

    @Test
    void findActiveByRoomId_loc_giuong_ngung_dung_va_giuong_co_nguoi() {
        Room room = saveRoom(noi.getId(), "201", 3);
        jdbcTemplate.update("UPDATE bed SET is_occupied = 1 WHERE code = '201.1'");
        jdbcTemplate.update("UPDATE bed SET is_active = 0 WHERE code = '201.3'");
        flushAndClear();

        assertThat(bedDao.findActiveByRoomId(room.getId(), false)).extracting(Bed::getCode)
                .containsExactly("201.1", "201.2");
        assertThat(bedDao.findActiveByRoomId(room.getId(), true)).extracting(Bed::getCode)
                .containsExactly("201.2");
    }

    @Test
    void findByCode_va_findRoomIdByBedId() {
        Room room = saveRoom(noi.getId(), "201", 2);

        assertThat(roomDao.findByCode("201")).map(Room::getId).contains(room.getId());
        assertThat(roomDao.findByCode("999")).isEmpty();
        Bed bed = bed("201.2");
        assertThat(bedDao.findRoomIdByBedId(bed.getId())).contains(room.getId());
        assertThat(bedDao.findRoomIdByBedId(-1L)).isEmpty();
        assertThat(bedDao.findByCode("201.9")).isEmpty();
    }

    @Test
    void findByIdForUpdate_doc_lai_du_lieu_moi_nhat_du_entity_da_nam_trong_context() {
        Room room = saveRoom(noi.getId(), "201", 1);
        Bed bed = bed("201.1");
        assertThat(bed.getIsOccupied()).isFalse();

        // Mo phong giao dich khac vua commit: doi thang xuong DB, entity trong context van cu.
        jdbcTemplate.update("UPDATE bed SET is_occupied = 1 WHERE id = ?", bed.getId());

        assertThat(bedDao.findByIdForUpdate(bed.getId())).get().extracting(Bed::getIsOccupied).isEqualTo(true);
        jdbcTemplate.update("UPDATE room SET is_full = 1 WHERE id = ?", room.getId());
        assertThat(roomDao.findByIdForUpdate(room.getId())).get().extracting(Room::getIsFull).isEqualTo(true);
        assertThat(roomDao.findByIdForUpdate(-1L)).isEmpty();
        assertThat(bedDao.findByIdForUpdate(-1L)).isEmpty();
    }

    @Test
    void findOpenByBedId_va_ByPatientId_chi_lay_dot_dang_mo() {
        saveRoom(noi.getId(), "201", 2);
        Bed b1 = bed("201.1");
        Bed b2 = bed("201.2");

        BedAssignment closed = assignment(b1.getId(), patientA.getId());
        closed.setReleasedAt(LocalDateTime.now());
        bedAssignmentDao.save(closed);
        bedAssignmentDao.flush();   // dong dot cu truoc: benh nhan A chi duoc co mot dot dang mo
        assignment(b2.getId(), patientA.getId());
        bedAssignmentDao.flush();

        assertThat(bedAssignmentDao.findOpenByBedIdForUpdate(b1.getId())).isEmpty();
        assertThat(bedAssignmentDao.findOpenByBedIdForUpdate(b2.getId())).isPresent();
        assertThat(bedAssignmentDao.findOpenByPatientIdForUpdate(patientA.getId()))
                .get().extracting(BedAssignment::getBedId).isEqualTo(b2.getId());
        assertThat(bedAssignmentDao.findOpenBedIdByPatientId(patientA.getId())).contains(b2.getId());
        assertThat(bedAssignmentDao.findOpenBedIdByPatientId(patientB.getId())).isEmpty();
    }

    @Test
    void unique_mot_giuong_chi_co_mot_dot_nam_dang_mo() {
        saveRoom(noi.getId(), "201", 1);
        Bed b = bed("201.1");
        assignment(b.getId(), patientA.getId());
        bedAssignmentDao.flush();

        // INSERT cua khoa IDENTITY chay ngay khi save, nen loi UNIQUE nem ra o day.
        assertThatThrownBy(() -> assignment(b.getId(), patientB.getId()))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("uk_bed_assignment_open_bed");
    }

    @Test
    void unique_mot_benh_nhan_chi_nam_mot_giuong_cung_luc() {
        saveRoom(noi.getId(), "201", 2);
        assignment(bed("201.1").getId(), patientA.getId());
        bedAssignmentDao.flush();

        Long secondBedId = bed("201.2").getId();
        assertThatThrownBy(() -> assignment(secondBedId, patientA.getId()))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("uk_bed_assignment_open_patient");
    }

    @Test
    void sau_khi_dong_dot_cu_giuong_duoc_nguoi_khac_dung_va_benh_nhan_cu_sang_giuong_khac() {
        saveRoom(noi.getId(), "201", 2);
        Bed b1 = bed("201.1");
        Bed b2 = bed("201.2");
        BedAssignment first = assignment(b1.getId(), patientA.getId());
        bedAssignmentDao.flush();

        first.setReleasedAt(LocalDateTime.now());
        bedAssignmentDao.save(first);
        bedAssignmentDao.flush();

        // Khong nem loi: dot cu da dong nen giuong 201.1 va benh nhan A khong con bi giu.
        assignment(b1.getId(), patientB.getId());
        assignment(b2.getId(), patientA.getId());
        bedAssignmentDao.flush();

        assertThat(countAssignments()).isEqualTo(3);
        assertThat(countOpenAssignments()).isEqualTo(2);
    }

    @Test
    void check_schema_tu_choi_ma_buong_va_ma_giuong_sai_quy_tac() {
        Room room = saveRoom(noi.getId(), "201", 1);
        flushAndClear();

        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO room (code, floor_no, department_id) VALUES ('P101', 1, ?)", noi.getId()))
                .hasMessageContaining("ck_room_code");
        // 301 la tang 3 nhung khai floor_no = 2 -> ck_room_floor
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO room (code, floor_no, department_id) VALUES ('301', 2, ?)", noi.getId()))
                .hasMessageContaining("ck_room_floor");
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO bed (room_id, code, bed_no) VALUES (?, 'B1', 5)", room.getId()))
                .hasMessageContaining("ck_bed_code");
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO bed (room_id, code, bed_no) VALUES (?, '201.0', 0)", room.getId()))
                .hasMessageContaining("ck_bed_code");
    }

    private BedAssignment assignment(Long bedId, Long patientId) {
        BedAssignment a = new BedAssignment();
        a.setBedId(bedId);
        a.setPatientId(patientId);
        a.setAssignedAt(LocalDateTime.now());
        return bedAssignmentDao.save(a);
    }
}
