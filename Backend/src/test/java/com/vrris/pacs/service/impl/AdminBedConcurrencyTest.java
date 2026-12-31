package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.BedDao;
import com.vrris.pacs.dao.RoomDao;
import com.vrris.pacs.dto.request.AdminBedCreateRequest;
import com.vrris.pacs.dto.request.AdminBedUpdateRequest;
import com.vrris.pacs.dto.request.AdminRoomUpdateRequest;
import com.vrris.pacs.dto.request.BedAssignRequest;
import com.vrris.pacs.exception.ApiException;
import com.vrris.pacs.security.JwtService;
import com.vrris.pacs.service.AdminCatalogService;
import com.vrris.pacs.service.BedAssignmentService;
import com.vrris.pacs.support.AbstractIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.time.Duration;
import java.util.List;
import javax.sql.DataSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Quản trị viên sửa buồng/giường cùng lúc với người khác xếp bệnh nhân vào giường (doc/17 mục 4.4).
 *
 * Mỗi test: transaction của quản trị viên đã đọc buồng/giường, người khác xếp giường và commit trước, rồi
 * quản trị viên mới ghi. Bản ghi của quản trị viên không được dựa trên dữ liệu cũ. KHÔNG dùng @Transactional ở
 * mức test vì cần hai transaction thật; dữ liệu được xóa ở @AfterEach.
 */
class AdminBedConcurrencyTest extends AbstractIntegrationTest {

    private static final String ACTOR = "admin_bed_conc";
    private static final String ROOM = "977";

    @Autowired
    private AdminCatalogService adminCatalogService;
    @Autowired
    private BedAssignmentService bedAssignmentService;
    @Autowired
    private RoomDao roomDao;
    @Autowired
    private BedDao bedDao;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private PlatformTransactionManager transactionManager;
    @Autowired
    private DataSource dataSource;
    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JwtService jwtService;

    private TransactionTemplate adminTx;
    private TransactionTemplate otherTx;
    private Long roomId;
    private Long bedId;
    private Long patientId;
    private Long otherDepartmentId;

    @BeforeEach
    void setUp() {
        cleanUp();
        adminTx = new TransactionTemplate(transactionManager);
        otherTx = new TransactionTemplate(transactionManager);
        otherTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);

        Long departmentId = insertDepartment("K_BEDCONC1");
        otherDepartmentId = insertDepartment("K_BEDCONC2");
        jdbcTemplate.update("INSERT INTO room (code, floor_no, department_id, is_active, is_full) VALUES (?, 9, ?, 1, 0)",
                ROOM, departmentId);
        roomId = jdbcTemplate.queryForObject("SELECT id FROM room WHERE code = ?", Long.class, ROOM);
        jdbcTemplate.update("INSERT INTO bed (room_id, code, bed_no, is_active, is_occupied) VALUES (?, ?, 1, 1, 0)",
                roomId, ROOM + ".1");
        bedId = jdbcTemplate.queryForObject("SELECT id FROM bed WHERE code = ?", Long.class, ROOM + ".1");
        jdbcTemplate.update("INSERT INTO patient (patient_code, full_name) VALUES ('BN_BEDCONC', 'Benh nhan gia lap')");
        patientId = jdbcTemplate.queryForObject("SELECT id FROM patient WHERE patient_code = 'BN_BEDCONC'", Long.class);

        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                ACTOR, null, List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));
    }

    @AfterEach
    void cleanUp() {
        SecurityContextHolder.clearContext();
        jdbcTemplate.update("DELETE FROM audit_log WHERE actor_username = ?", ACTOR);
        jdbcTemplate.update("DELETE FROM bed_assignment WHERE patient_id IN "
                + "(SELECT id FROM patient WHERE patient_code = 'BN_BEDCONC')");
        jdbcTemplate.update("DELETE FROM patient WHERE patient_code = 'BN_BEDCONC'");
        jdbcTemplate.update("DELETE FROM bed WHERE room_id IN (SELECT id FROM room WHERE code = ?)", ROOM);
        jdbcTemplate.update("DELETE FROM room WHERE code = ?", ROOM);
        jdbcTemplate.update("DELETE FROM department WHERE code IN ('K_BEDCONC1', 'K_BEDCONC2')");
    }

    @Test
    void ngung_giuong_vua_co_nguoi_nam_tra_409_va_khong_ghi_de_co_giuong() {
        Throwable thrown = catchThrowable(() -> adminTx.executeWithoutResult(tx -> {
            bedDao.findById(bedId).orElseThrow();
            assignByOtherUser();
            adminCatalogService.updateBed(bedId, new AdminBedUpdateRequest(false));
        }));

        assertThat(thrown).isInstanceOfSatisfying(ApiException.class,
                ex -> assertThat(ex.getCode()).isEqualTo("BED_CURRENTLY_OCCUPIED"));
        assertThat(flag("SELECT is_occupied FROM bed WHERE id = ?", bedId)).isTrue();
        assertThat(flag("SELECT is_active FROM bed WHERE id = ?", bedId)).isTrue();
    }

    @Test
    void ngung_buong_vua_co_nguoi_nam_tra_409() {
        Throwable thrown = catchThrowable(() -> adminTx.executeWithoutResult(tx -> {
            roomDao.findById(roomId).orElseThrow();
            assignByOtherUser();
            adminCatalogService.updateRoom(roomId, new AdminRoomUpdateRequest(null, false));
        }));

        assertThat(thrown).isInstanceOfSatisfying(ApiException.class,
                ex -> assertThat(ex.getCode()).isEqualTo("ROOM_HAS_OCCUPIED_BEDS"));
        assertThat(flag("SELECT is_active FROM room WHERE id = ?", roomId)).isTrue();
    }

    @Test
    void doi_khoa_cua_buong_khong_ghi_de_co_het_cho() {
        adminTx.executeWithoutResult(tx -> {
            roomDao.findById(roomId).orElseThrow();
            assignByOtherUser();
            adminCatalogService.updateRoom(roomId, new AdminRoomUpdateRequest(otherDepartmentId, null));
        });

        assertThat(flag("SELECT is_full FROM room WHERE id = ?", roomId)).isTrue();
        assertThat(jdbcTemplate.queryForObject("SELECT department_id FROM room WHERE id = ?", Long.class, roomId))
                .isEqualTo(otherDepartmentId);
    }

    @Test
    void them_giuong_trong_vao_buong_vua_day_bo_co_het_cho() {
        adminTx.executeWithoutResult(tx -> {
            roomDao.findById(roomId).orElseThrow();
            assignByOtherUser();
            adminCatalogService.createBed(roomId, new AdminBedCreateRequest(2, true));
        });

        assertThat(flag("SELECT is_full FROM room WHERE id = ?", roomId)).isFalse();
    }

    /** Người khác giữ khóa buồng mãi không nhả: chỉ chờ vài giây rồi báo 409, không treo 50 giây rồi trả 500. */
    @Test
    void buong_bi_giu_khoa_qua_lau_tra_409_RESOURCE_BUSY() throws Exception {
        try (Connection holder = dataSource.getConnection()) {
            holder.setAutoCommit(false);
            try (PreparedStatement lock = holder.prepareStatement("SELECT id FROM room WHERE id = ? FOR UPDATE")) {
                lock.setLong(1, roomId);
                lock.executeQuery();

                long startedAt = System.nanoTime();
                mockMvc.perform(patch("/admin/beds/{id}", bedId)
                                .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtService.generateToken(ACTOR, List.of("ADMIN")))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"is_active\": false}"))
                        .andExpect(status().isConflict())
                        .andExpect(jsonPath("$.code").value("RESOURCE_BUSY"));
                assertThat(Duration.ofNanos(System.nanoTime() - startedAt)).isLessThan(Duration.ofSeconds(20));
            } finally {
                holder.rollback();
            }
        }

        assertThat(flag("SELECT is_active FROM bed WHERE id = ?", bedId)).isTrue();
    }

    private void assignByOtherUser() {
        otherTx.executeWithoutResult(inner ->
                bedAssignmentService.assign(bedId, new BedAssignRequest(patientId, null)));
    }

    private boolean flag(String sql, Long id) {
        return Boolean.TRUE.equals(jdbcTemplate.queryForObject(sql, Boolean.class, id));
    }

    private Long insertDepartment(String code) {
        jdbcTemplate.update("INSERT INTO department (code, name, type, sort_order, is_active) VALUES (?, ?, 'KHOA', 1, 1)",
                code, "Khoa " + code);
        return jdbcTemplate.queryForObject("SELECT id FROM department WHERE code = ?", Long.class, code);
    }
}
