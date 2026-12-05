package com.vrris.pacs.rest;

import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Room;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.support.AbstractBedIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Buong / giuong khi tao va sua chi dinh (doc/17-quan-ly-buong-giuong.md muc 3-4): chi chon trong danh
 * muc, dung quy tac dat ten, thuoc khoa chi dinh, chi benh nhan noi tru, chi ADMIN/CLINICIAN duoc chon.
 */
class ImagingOrderBedLocationTest extends AbstractBedIntegrationTest {

    private Department noi;
    private Department ngoai;
    private Room room201;
    private Patient patientA;
    private Patient patientB;
    private ServiceItem serviceItem;
    private String clinician;

    @BeforeEach
    void seed() {
        noi = saveDepartment("NOI");
        ngoai = saveDepartment("NGOAI");
        room201 = saveRoom(noi.getId(), "201", 3);
        saveRoom(noi.getId(), "202", 2);
        saveRoom(ngoai.getId(), "301", 2);
        patientA = savePatient("TEST0001");
        patientB = savePatient("TEST0002");
        serviceItem = saveServiceItem("CT_SO_NAO");
        clinician = token("bslamsang", "CLINICIAN");
    }

    private Map<String, Object> orderBody(Patient patient, Department department, String patientClass,
                                          String room, String bed) {
        Map<String, Object> study = new LinkedHashMap<>();
        study.put("service_item_id", serviceItem.getId());
        study.put("scheduled_at", "2026-12-10T08:00:00");
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_id", patient.getId());
        body.put("ordering_department_id", department.getId());
        body.put("ordering_doctor_name", "BS Lam Sang");
        body.put("patient_class", patientClass);
        if (room != null) {
            body.put("room", room);
        }
        if (bed != null) {
            body.put("bed", bed);
        }
        body.put("studies", List.of(study));
        return body;
    }

    private ResultActions create(String token, Map<String, Object> body) throws Exception {
        return mockMvc.perform(post("/imaging-orders")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    }

    private Long createOk(Patient patient, String room, String bed) throws Exception {
        String json = create(clinician, orderBody(patient, noi, "INPATIENT", room, bed))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return ((Number) objectMapper.readValue(json, Map.class).get("id")).longValue();
    }

    private ResultActions update(String token, Long orderId, Map<String, Object> body) throws Exception {
        return mockMvc.perform(patch("/imaging-orders/" + orderId)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    }

    private boolean occupied(String bedCode) {
        flushAndClear();
        return Boolean.TRUE.equals(jdbcTemplate.queryForObject(
                "SELECT is_occupied FROM bed WHERE code = ?", Boolean.class, bedCode));
    }

    /* ------------------------------------------------------------------------------- tao */

    @Test
    void create_noi_tru_chon_buong_giuong_hop_le_xep_benh_nhan_vao_giuong() throws Exception {
        create(clinician, orderBody(patientA, noi, "INPATIENT", "201", "201.1"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.room").value("201"))
                .andExpect(jsonPath("$.bed").value("201.1"));

        assertThat(occupied("201.1")).isTrue();
        assertThat(countOpenAssignments()).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT patient_id FROM bed_assignment WHERE released_at IS NULL", Long.class))
                .isEqualTo(patientA.getId());
    }

    @Test
    void create_cat_khoang_trang_quanh_ma_buong_giuong() throws Exception {
        create(clinician, orderBody(patientA, noi, "INPATIENT", " 201 ", " 201.2 "))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.room").value("201"))
                .andExpect(jsonPath("$.bed").value("201.2"));
    }

    @Test
    void create_noi_tru_khong_chon_giuong_van_tao_duoc_va_khong_xep_giuong() throws Exception {
        create(clinician, orderBody(patientA, noi, "INPATIENT", null, null))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.room").doesNotExist());

        assertThat(countAssignments()).isZero();
    }

    @Test
    void create_chuoi_rong_cho_buong_giuong_duoc_coi_la_khong_chon() throws Exception {
        create(clinician, orderBody(patientA, noi, "OUTPATIENT", "", "  "))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.room").doesNotExist())
                .andExpect(jsonPath("$.bed").doesNotExist());

        assertThat(countAssignments()).isZero();
    }

    @Test
    void create_cung_benh_nhan_them_chi_dinh_cung_giuong_khong_tao_dot_nam_moi() throws Exception {
        createOk(patientA, "201", "201.1");
        createOk(patientA, "201", "201.1");

        assertThat(countAssignments()).isEqualTo(1);
    }

    @Test
    void create_ngoai_tru_kem_buong_giuong_tra_422() throws Exception {
        create(clinician, orderBody(patientA, noi, "OUTPATIENT", "201", "201.1"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("ORDER_LOCATION_ONLY_INPATIENT"));

        assertThat(countAssignments()).isZero();
    }

    @Test
    void create_chi_chon_buong_hoac_chi_chon_giuong_tra_422_ORDER_LOCATION_INCOMPLETE() throws Exception {
        create(clinician, orderBody(patientA, noi, "INPATIENT", "201", null))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("ORDER_LOCATION_INCOMPLETE"));
        create(clinician, orderBody(patientA, noi, "INPATIENT", null, "201.1"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("ORDER_LOCATION_INCOMPLETE"));
    }

    @Test
    void create_ma_sai_quy_tac_dat_ten_tra_422() throws Exception {
        // Dung cac gia tri kieu cu gan tay trong du lieu demo truoc 2026-12-04.
        create(clinician, orderBody(patientA, noi, "INPATIENT", "P101", "3"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("ROOM_CODE_INVALID"));
        create(clinician, orderBody(patientA, noi, "INPATIENT", "201", "3"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("BED_CODE_INVALID"));
        create(clinician, orderBody(patientA, noi, "INPATIENT", "201", "201.x"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("BED_CODE_INVALID"));
    }

    @Test
    void create_giuong_khong_thuoc_buong_da_chon_tra_422_BED_NOT_IN_ROOM() throws Exception {
        create(clinician, orderBody(patientA, noi, "INPATIENT", "201", "202.1"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("BED_NOT_IN_ROOM"));
    }

    @Test
    void create_ma_dung_quy_tac_nhung_khong_co_trong_danh_muc_tra_422() throws Exception {
        create(clinician, orderBody(patientA, noi, "INPATIENT", "299", "299.1"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("ROOM_NOT_FOUND"));
        create(clinician, orderBody(patientA, noi, "INPATIENT", "201", "201.9"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("BED_NOT_FOUND"));
    }

    @Test
    void create_buong_thuoc_khoa_khac_tra_422_ROOM_NOT_IN_DEPARTMENT() throws Exception {
        // Buong 301 thuoc khoa Ngoai, chi dinh lai ghi khoa Noi.
        create(clinician, orderBody(patientA, noi, "INPATIENT", "301", "301.1"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("ROOM_NOT_IN_DEPARTMENT"));
        // Dung khoa thi duoc.
        create(clinician, orderBody(patientA, ngoai, "INPATIENT", "301", "301.1"))
                .andExpect(status().isCreated());
    }

    @Test
    void create_giuong_dang_co_nguoi_khac_tra_409_va_khong_tao_chi_dinh() throws Exception {
        createOk(patientA, "201", "201.1");

        create(clinician, orderBody(patientB, noi, "INPATIENT", "201", "201.1"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BED_OCCUPIED"));

        flushAndClear();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM imaging_order WHERE patient_id = ?", Integer.class, patientB.getId()))
                .isZero();
    }

    @Test
    void create_giuong_cuoi_cung_cua_buong_thi_buong_het_cho() throws Exception {
        saveRoom(noi.getId(), "203", 1);
        createOk(patientA, "203", "203.1");

        flushAndClear();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT is_full FROM room WHERE code = '203'", Boolean.class)).isTrue();
    }

    @Test
    void create_ky_thuat_vien_khong_duoc_chon_giuong_nhung_tao_chi_dinh_khong_giuong_van_duoc() throws Exception {
        String ktv = token("ktv", "TECHNICIAN");
        create(ktv, orderBody(patientA, noi, "INPATIENT", "201", "201.1"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        assertThat(countAssignments()).isZero();

        create(ktv, orderBody(patientA, noi, "INPATIENT", null, null)).andExpect(status().isCreated());
    }

    /* ------------------------------------------------------------------------------- sua */

    @Test
    void update_chi_gui_giuong_moi_la_chuyen_giuong_trong_buong_hien_tai() throws Exception {
        Long orderId = createOk(patientA, "201", "201.1");

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("bed", "201.3");
        update(clinician, orderId, body)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.room").value("201"))
                .andExpect(jsonPath("$.bed").value("201.3"));

        assertThat(occupied("201.1")).isFalse();
        assertThat(occupied("201.3")).isTrue();
        assertThat(countOpenAssignments()).isEqualTo(1);
        assertThat(countAssignments()).isEqualTo(2);
    }

    @Test
    void update_doi_sang_buong_khac_cung_khoa_gui_ca_buong_va_giuong() throws Exception {
        Long orderId = createOk(patientA, "201", "201.1");

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("room", "202");
        body.put("bed", "202.2");
        update(clinician, orderId, body)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.room").value("202"))
                .andExpect(jsonPath("$.bed").value("202.2"));

        assertThat(occupied("201.1")).isFalse();
        assertThat(occupied("202.2")).isTrue();
    }

    @Test
    void update_chi_gui_buong_ma_khong_gui_giuong_tra_422() throws Exception {
        Long orderId = createOk(patientA, "201", "201.1");

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("room", "202");
        update(clinician, orderId, body)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("ORDER_LOCATION_INCOMPLETE"));

        assertThat(occupied("201.1")).isTrue();
    }

    @Test
    void update_chuyen_sang_giuong_dang_co_nguoi_tra_409_va_giu_nguyen_giuong_cu() throws Exception {
        Long orderId = createOk(patientA, "201", "201.1");
        createOk(patientB, "201", "201.2");

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("bed", "201.2");
        update(clinician, orderId, body)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BED_OCCUPIED"));

        assertThat(occupied("201.1")).isTrue();
        assertThat(countOpenAssignments()).isEqualTo(2);
    }

    @Test
    void update_gan_giuong_cho_chi_dinh_ngoai_tru_tra_422() throws Exception {
        String json = create(clinician, orderBody(patientA, noi, "OUTPATIENT", null, null))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        Long orderId = ((Number) objectMapper.readValue(json, Map.class).get("id")).longValue();

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("room", "201");
        body.put("bed", "201.1");
        update(clinician, orderId, body)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("ORDER_LOCATION_ONLY_INPATIENT"));

        // Doi sang noi tru va gan giuong cung luc thi duoc.
        body.put("patient_class", "INPATIENT");
        update(clinician, orderId, body)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.patient_class").value("INPATIENT"))
                .andExpect(jsonPath("$.bed").value("201.1"));
    }

    @Test
    void update_chuyen_sang_ngoai_tru_tra_giuong_va_xoa_buong_giuong_tren_chi_dinh() throws Exception {
        saveRoom(noi.getId(), "203", 1);
        Long orderId = createOk(patientA, "203", "203.1");
        flushAndClear();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT is_full FROM room WHERE code = '203'", Boolean.class)).isTrue();

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_class", "OUTPATIENT");
        update(clinician, orderId, body)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.patient_class").value("OUTPATIENT"))
                .andExpect(jsonPath("$.room").doesNotExist())
                .andExpect(jsonPath("$.bed").doesNotExist());

        assertThat(occupied("203.1")).isFalse();
        assertThat(countOpenAssignments()).isZero();
        assertThat(countAssignments()).isEqualTo(1); // dot nam cu van con trong lich su, da dong
        assertThat(jdbcTemplate.queryForObject(
                "SELECT is_full FROM room WHERE code = '203'", Boolean.class)).isFalse();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT room FROM imaging_order WHERE id = ?", String.class, orderId)).isNull();
    }

    @Test
    void update_chuyen_sang_ngoai_tru_khong_tra_giuong_cua_chi_dinh_khac() throws Exception {
        // Benh nhan A nam 201.1 theo chi dinh dau; chi dinh thu hai cua A (ngoai tru, khong giuong) sua sang ngoai tru
        // khong duoc dong dot nam cua chi dinh dau.
        createOk(patientA, "201", "201.1");
        String json = create(clinician, orderBody(patientA, noi, "OUTPATIENT", null, null))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        Long secondId = ((Number) objectMapper.readValue(json, Map.class).get("id")).longValue();

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_class", "OUTPATIENT");
        update(clinician, secondId, body).andExpect(status().isOk());

        assertThat(occupied("201.1")).isTrue();
        assertThat(countOpenAssignments()).isEqualTo(1);
    }

    @Test
    void update_ky_thuat_vien_chuyen_sang_ngoai_tru_van_tra_giuong_de_du_lieu_nhat_quan() throws Exception {
        Long orderId = createOk(patientA, "201", "201.1");

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("patient_class", "OUTPATIENT");
        update(token("ktv", "TECHNICIAN"), orderId, body)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bed").doesNotExist());

        assertThat(occupied("201.1")).isFalse();
    }

    @Test
    void update_ky_thuat_vien_khong_duoc_doi_giuong_nhung_sua_truong_khac_van_duoc() throws Exception {
        Long orderId = createOk(patientA, "201", "201.1");
        String ktv = token("ktv", "TECHNICIAN");

        Map<String, Object> move = new LinkedHashMap<>();
        move.put("bed", "201.2");
        update(ktv, orderId, move).andExpect(status().isForbidden());
        assertThat(occupied("201.1")).isTrue();

        Map<String, Object> other = new LinkedHashMap<>();
        other.put("clinical_diagnosis", "Cap nhat chan doan");
        update(ktv, orderId, other)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bed").value("201.1"));
    }
}
