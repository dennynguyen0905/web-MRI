package com.vrris.pacs.rest;

import com.vrris.pacs.dao.DepartmentDao;
import com.vrris.pacs.dao.WardBedDao;
import com.vrris.pacs.dao.WardRoomDao;
import com.vrris.pacs.enu.DepartmentType;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.WardBed;
import com.vrris.pacs.model.WardRoom;
import com.vrris.pacs.security.JwtService;
import com.vrris.pacs.support.AbstractIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * GET /rooms (danh muc buong/giuong, V11) - nguon cho dropdown Buong/Giuong o form "Them ca chup".
 * Test tu seed (V12 la seed demo, bi bo qua trong test).
 */
@Transactional
class WardRoomControllerTest extends AbstractIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private DepartmentDao departmentDao;

    @Autowired
    private WardRoomDao wardRoomDao;

    @Autowired
    private WardBedDao wardBedDao;

    @Autowired
    private JwtService jwtService;

    private Long khoaNoiId;
    private Long khoaNgoaiId;
    private String token;

    @BeforeEach
    void seed() {
        token = jwtService.generateToken("bs.lamsang", List.of("CLINICIAN"));
        khoaNoiId = saveDepartment("RNOI", "Khoa Noi test", 1);
        khoaNgoaiId = saveDepartment("RNGOAI", "Khoa Ngoai test", 2);

        Long p102 = saveRoom(khoaNoiId, "P102", "Buong 102", 2, true);
        Long p101 = saveRoom(khoaNoiId, "P101", "Buong 101", 1, true);
        saveRoom(khoaNoiId, "P199", "Buong da dong", 3, false);
        saveRoom(khoaNgoaiId, "P201", "Buong 201", 1, true);

        saveBed(p101, "2", 2, true);
        saveBed(p101, "1", 1, true);
        saveBed(p101, "9", 3, false);
        saveBed(p102, "1", 1, true);
    }

    @Test
    void loc_theo_khoa_sap_theo_sort_order_va_kem_giuong_dang_hoat_dong() throws Exception {
        mockMvc.perform(get("/rooms").param("department_id", String.valueOf(khoaNoiId))
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].code").value("P101"))
                .andExpect(jsonPath("$[0].department_id").value(khoaNoiId))
                .andExpect(jsonPath("$[0].beds.length()").value(2))
                .andExpect(jsonPath("$[0].beds[0].code").value("1"))
                .andExpect(jsonPath("$[0].beds[1].code").value("2"))
                .andExpect(jsonPath("$[1].code").value("P102"))
                .andExpect(jsonPath("$[1].beds.length()").value(1));
    }

    @Test
    void khong_loc_khoa_thi_tra_moi_buong_dang_hoat_dong() throws Exception {
        mockMvc.perform(get("/rooms").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.code == 'P201')].department_id").value(khoaNgoaiId.intValue()))
                .andExpect(jsonPath("$[?(@.code == 'P199')]").isEmpty());
    }

    @Test
    void tra_ve_401_khi_khong_co_token() throws Exception {
        mockMvc.perform(get("/rooms"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    private Long saveDepartment(String code, String name, int sortOrder) {
        Department d = new Department();
        d.setCode(code);
        d.setName(name);
        d.setType(DepartmentType.KHOA);
        d.setSortOrder(sortOrder);
        d.setIsActive(true);
        return departmentDao.save(d).getId();
    }

    private Long saveRoom(Long departmentId, String code, String name, int sortOrder, boolean active) {
        WardRoom r = new WardRoom();
        r.setDepartmentId(departmentId);
        r.setCode(code);
        r.setName(name);
        r.setSortOrder(sortOrder);
        r.setIsActive(active);
        return wardRoomDao.save(r).getId();
    }

    private void saveBed(Long roomId, String code, int sortOrder, boolean active) {
        WardBed b = new WardBed();
        b.setRoomId(roomId);
        b.setCode(code);
        b.setSortOrder(sortOrder);
        b.setIsActive(active);
        wardBedDao.save(b);
    }
}
