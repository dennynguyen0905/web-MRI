package com.vrris.pacs.rest;

import com.vrris.pacs.dao.AuditLogDao;
import com.vrris.pacs.enums.AuditAction;
import com.vrris.pacs.enums.AuditEntityType;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.Room;
import com.vrris.pacs.support.AbstractBedIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * POST /beds/{id}/assignments va /release (doc/17-quan-ly-buong-giuong.md muc 4): xep, chuyen, tra
 * giuong, co is_occupied / is_full, quyen bed.assign / bed.release, tranh chap giuong.
 */
class BedControllerTest extends AbstractBedIntegrationTest {

    @Autowired
    private AuditLogDao auditLogDao;

    private Department noi;
    private Room room201;
    private Room room202;
    private Patient patientA;
    private Patient patientB;
    private String clinician;

    @BeforeEach
    void seed() {
        noi = saveDepartment("NOI");
        room201 = saveRoom(noi.getId(), "201", 2);
        room202 = saveRoom(noi.getId(), "202", 2);
        patientA = savePatient("TEST0001");
        patientB = savePatient("TEST0002");
        clinician = token("bslamsang", "CLINICIAN");
    }

    private ResultActions assign(String token, String bedCode, Long patientId) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        if (patientId != null) {
            body.put("patient_id", patientId);
        }
        return mockMvc.perform(post("/beds/" + bed(bedCode).getId() + "/assignments")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    }

    private ResultActions release(String token, String bedCode) throws Exception {
        return mockMvc.perform(post("/beds/" + bed(bedCode).getId() + "/release")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
    }

    private boolean occupied(String bedCode) {
        flushAndClear();
        return Boolean.TRUE.equals(jdbcTemplate.queryForObject(
                "SELECT is_occupied FROM bed WHERE code = ?", Boolean.class, bedCode));
    }

    private boolean full(Room room) {
        flushAndClear();
        return Boolean.TRUE.equals(jdbcTemplate.queryForObject(
                "SELECT is_full FROM room WHERE id = ?", Boolean.class, room.getId()));
    }

    /* ------------------------------------------------------------------------- xep giuong */

    @Test
    void assign_thanh_cong_giuong_co_nguoi_phong_chua_day() throws Exception {
        assign(clinician, "201.1", patientA.getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bed_code").value("201.1"))
                .andExpect(jsonPath("$.room_code").value("201"))
                .andExpect(jsonPath("$.patient_id").value(patientA.getId()))
                .andExpect(jsonPath("$.assigned_at").isNotEmpty())
                .andExpect(jsonPath("$.released_at").doesNotExist());

        assertThat(occupied("201.1")).isTrue();
        assertThat(occupied("201.2")).isFalse();
        assertThat(full(room201)).isFalse();
        assertThat(countOpenAssignments()).isEqualTo(1);
    }

    @Test
    void assign_giuong_cuoi_cung_thi_phong_het_cho_va_tra_giuong_thi_het_day() throws Exception {
        assign(clinician, "201.1", patientA.getId()).andExpect(status().isOk());
        assign(clinician, "201.2", patientB.getId()).andExpect(status().isOk());

        assertThat(full(room201)).isTrue();
        mockMvc.perform(get("/rooms").param("available_only", "true")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + clinician))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].code").value("202"));
        mockMvc.perform(get("/rooms").header(HttpHeaders.AUTHORIZATION, "Bearer " + clinician))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].is_full").value(true));

        release(clinician, "201.1").andExpect(status().isOk());
        assertThat(full(room201)).isFalse();
        mockMvc.perform(get("/rooms").param("available_only", "true")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + clinician))
                .andExpect(jsonPath("$.length()").value(2));
    }

    @Test
    void assign_giuong_dang_co_nguoi_khac_tra_409_va_khong_doi_gi() throws Exception {
        assign(clinician, "201.1", patientA.getId()).andExpect(status().isOk());

        assign(clinician, "201.1", patientB.getId())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BED_OCCUPIED"));

        assertThat(countOpenAssignments()).isEqualTo(1);
        assertThat(occupied("201.1")).isTrue();
    }

    @Test
    void assign_lai_dung_giuong_dang_nam_la_idempotent_khong_tao_dot_moi() throws Exception {
        assign(clinician, "201.1", patientA.getId()).andExpect(status().isOk());
        assign(clinician, "201.1", patientA.getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bed_code").value("201.1"));

        assertThat(countAssignments()).isEqualTo(1);
    }

    /* ----------------------------------------------------------------------- chuyen giuong */

    @Test
    void assign_benh_nhan_dang_nam_giuong_khac_la_chuyen_giuong_cung_buong() throws Exception {
        assign(clinician, "201.1", patientA.getId()).andExpect(status().isOk());
        assign(clinician, "201.2", patientA.getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bed_code").value("201.2"));

        assertThat(occupied("201.1")).isFalse();
        assertThat(occupied("201.2")).isTrue();
        // Lich su giu nguyen: 2 dot (1 da dong, 1 dang mo).
        assertThat(countAssignments()).isEqualTo(2);
        assertThat(countOpenAssignments()).isEqualTo(1);
    }

    @Test
    void chuyen_giuong_sang_buong_khac_nha_buong_cu_va_cap_nhat_ca_hai_co_het_cho() throws Exception {
        assign(clinician, "201.1", patientA.getId()).andExpect(status().isOk());
        assign(clinician, "201.2", patientB.getId()).andExpect(status().isOk());
        assertThat(full(room201)).isTrue();

        // Benh nhan A sang phong 202: phong 201 het day, phong 202 chua day.
        assign(clinician, "202.1", patientA.getId()).andExpect(status().isOk());

        assertThat(full(room201)).isFalse();
        assertThat(full(room202)).isFalse();
        assertThat(occupied("201.1")).isFalse();
        assertThat(occupied("202.1")).isTrue();
        assertThat(countOpenAssignments()).isEqualTo(2);
    }

    @Test
    void chuyen_giuong_sang_giuong_dang_co_nguoi_tra_409_va_benh_nhan_van_o_giuong_cu() throws Exception {
        assign(clinician, "201.1", patientA.getId()).andExpect(status().isOk());
        assign(clinician, "201.2", patientB.getId()).andExpect(status().isOk());

        assign(clinician, "201.2", patientA.getId())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BED_OCCUPIED"));

        assertThat(countOpenAssignments()).isEqualTo(2);
        assertThat(occupied("201.1")).isTrue();
    }

    /* ----------------------------------------------------------------------------- tra giuong */

    @Test
    void release_dong_dot_nam_va_dat_lai_co() throws Exception {
        assign(clinician, "201.1", patientA.getId()).andExpect(status().isOk());

        release(clinician, "201.1")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.patient_id").value(patientA.getId()))
                .andExpect(jsonPath("$.released_at").isNotEmpty());

        assertThat(occupied("201.1")).isFalse();
        assertThat(countOpenAssignments()).isZero();
        assertThat(countAssignments()).isEqualTo(1);
        // Tra roi thi benh nhan va giuong deu dung lai duoc.
        assign(clinician, "201.1", patientB.getId()).andExpect(status().isOk());
        assign(clinician, "202.1", patientA.getId()).andExpect(status().isOk());
    }

    @Test
    void release_giuong_dang_trong_tra_409_BED_NOT_OCCUPIED() throws Exception {
        release(clinician, "201.1")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BED_NOT_OCCUPIED"));
    }

    /* ----------------------------------------------------------------------------- loi dau vao */

    @Test
    void tra_404_khi_giuong_khong_ton_tai() throws Exception {
        mockMvc.perform(post("/beds/-1/assignments")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + clinician)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patient_id\":" + patientA.getId() + "}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("BED_NOT_FOUND"));
        mockMvc.perform(post("/beds/-1/release").header(HttpHeaders.AUTHORIZATION, "Bearer " + clinician))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("BED_NOT_FOUND"));
    }

    @Test
    void assign_tra_422_khi_benh_nhan_khong_ton_tai_va_400_khi_thieu_patient_id() throws Exception {
        assign(clinician, "201.1", -1L)
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("BED_ASSIGNMENT_PATIENT_NOT_FOUND"));
        assign(clinician, "201.1", null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    void assign_giuong_da_ngung_dung_tra_422_BED_INACTIVE() throws Exception {
        jdbcTemplate.update("UPDATE bed SET is_active = 0 WHERE code = '201.1'");
        flushAndClear();

        assign(clinician, "201.1", patientA.getId())
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("BED_INACTIVE"));
    }

    /* ------------------------------------------------------------------------------- quyen */

    @Test
    void chi_ADMIN_va_CLINICIAN_duoc_xep_va_tra_giuong() throws Exception {
        for (String role : new String[]{"TECHNICIAN", "RADIOLOGIST", "APPROVER"}) {
            String t = token("u." + role, role);
            assign(t, "201.1", patientA.getId())
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("FORBIDDEN"));
            release(t, "201.1").andExpect(status().isForbidden());
        }
        assertThat(countAssignments()).isZero();

        assign(token("admin", "ADMIN"), "201.1", patientA.getId()).andExpect(status().isOk());
        release(token("admin", "ADMIN"), "201.1").andExpect(status().isOk());
        assign(clinician, "201.1", patientA.getId()).andExpect(status().isOk());
    }

    @Test
    void tra_401_khi_khong_co_token() throws Exception {
        mockMvc.perform(post("/beds/" + bed("201.1").getId() + "/assignments")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"patient_id\":" + patientA.getId() + "}"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/beds/" + bed("201.1").getId() + "/release"))
                .andExpect(status().isUnauthorized());
    }

    /* -------------------------------------------------------------------------------- audit */

    @Test
    void xep_va_tra_giuong_deu_ghi_audit_log_BED_ASSIGNMENT_kem_benh_nhan() throws Exception {
        assign(clinician, "201.1", patientA.getId()).andExpect(status().isOk());
        release(clinician, "201.1").andExpect(status().isOk());

        assertThat(auditLogDao.findAll()).anySatisfy(log -> {
            assertThat(log.getEntityType()).isEqualTo(AuditEntityType.BED_ASSIGNMENT);
            assertThat(log.getAction()).isEqualTo(AuditAction.CREATE);
            assertThat(log.getPatientId()).isEqualTo(patientA.getId());
            assertThat(log.getActorUsername()).isEqualTo("bslamsang");
        });
        assertThat(auditLogDao.findAll()).anySatisfy(log -> {
            assertThat(log.getEntityType()).isEqualTo(AuditEntityType.BED_ASSIGNMENT);
            assertThat(log.getAction()).isEqualTo(AuditAction.UPDATE);
            assertThat(log.getPatientId()).isEqualTo(patientA.getId());
        });
    }
}
