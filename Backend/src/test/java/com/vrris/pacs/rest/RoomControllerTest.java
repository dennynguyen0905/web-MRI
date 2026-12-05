package com.vrris.pacs.rest;

import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Room;
import com.vrris.pacs.support.AbstractBedIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** GET /rooms va GET /rooms/{id}/beds - danh muc cho dropdown Khoa -> Buong -> Giuong (doc/17). */
class RoomControllerTest extends AbstractBedIntegrationTest {

    private Department noi;
    private Department ngoai;
    private Room room201;
    private String bearer;

    @BeforeEach
    void seed() {
        noi = saveDepartment("NOI");
        ngoai = saveDepartment("NGOAI");
        room201 = saveRoom(noi.getId(), "201", 3);
        saveRoom(noi.getId(), "202", 2);
        saveRoom(ngoai.getId(), "301", 2);
        bearer = "Bearer " + token("bs.cdha", "RADIOLOGIST");
    }

    @Test
    void listRooms_tra_moi_buong_dang_dung_sap_theo_tang_kem_co_het_cho() throws Exception {
        mockMvc.perform(get("/rooms").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].code").value("201"))
                .andExpect(jsonPath("$[0].floor_no").value(2))
                .andExpect(jsonPath("$[0].department_id").value(noi.getId()))
                .andExpect(jsonPath("$[0].is_full").value(false))
                .andExpect(jsonPath("$[2].code").value("301"));
    }

    @Test
    void listRooms_loc_theo_khoa() throws Exception {
        mockMvc.perform(get("/rooms").param("department_id", String.valueOf(ngoai.getId()))
                        .header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].code").value("301"));
    }

    @Test
    void listRooms_available_only_bo_buong_het_cho() throws Exception {
        jdbcTemplate.update("UPDATE room SET is_full = 1 WHERE code = '202'");
        flushAndClear();

        mockMvc.perform(get("/rooms").param("department_id", String.valueOf(noi.getId()))
                        .header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[1].code").value("202"))
                .andExpect(jsonPath("$[1].is_full").value(true));

        mockMvc.perform(get("/rooms").param("department_id", String.valueOf(noi.getId()))
                        .param("available_only", "true")
                        .header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].code").value("201"));
    }

    @Test
    void listBeds_tra_giuong_theo_so_giuong_kem_co_dang_co_nguoi() throws Exception {
        jdbcTemplate.update("UPDATE bed SET is_occupied = 1 WHERE code = '201.2'");
        flushAndClear();

        mockMvc.perform(get("/rooms/" + room201.getId() + "/beds").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].code").value("201.1"))
                .andExpect(jsonPath("$[0].bed_no").value(1))
                .andExpect(jsonPath("$[0].room_id").value(room201.getId()))
                .andExpect(jsonPath("$[0].is_occupied").value(false))
                .andExpect(jsonPath("$[1].is_occupied").value(true));

        mockMvc.perform(get("/rooms/" + room201.getId() + "/beds").param("available_only", "true")
                        .header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].code").value("201.1"))
                .andExpect(jsonPath("$[1].code").value("201.3"));
    }

    @Test
    void listBeds_tra_404_khi_buong_khong_ton_tai_hoac_da_ngung_dung() throws Exception {
        mockMvc.perform(get("/rooms/-1/beds").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ROOM_NOT_FOUND"));

        jdbcTemplate.update("UPDATE room SET is_active = 0 WHERE id = ?", room201.getId());
        flushAndClear();
        mockMvc.perform(get("/rooms/" + room201.getId() + "/beds").header(HttpHeaders.AUTHORIZATION, bearer))
                .andExpect(status().isNotFound());
    }

    @Test
    void moi_vai_tro_doc_duoc_danh_muc() throws Exception {
        for (String role : new String[]{"ADMIN", "CLINICIAN", "TECHNICIAN", "RADIOLOGIST", "APPROVER"}) {
            mockMvc.perform(get("/rooms").header(HttpHeaders.AUTHORIZATION, "Bearer " + token("u." + role, role)))
                    .andExpect(status().isOk());
        }
    }

    @Test
    void tra_401_khi_khong_co_token_va_403_khi_token_khong_co_vai_tro() throws Exception {
        mockMvc.perform(get("/rooms"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
        mockMvc.perform(get("/rooms/" + room201.getId() + "/beds"))
                .andExpect(status().isUnauthorized());

        String noRole = jwtService.generateToken("nguoi.la", java.util.List.of());
        mockMvc.perform(get("/rooms").header(HttpHeaders.AUTHORIZATION, "Bearer " + noRole))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }
}
