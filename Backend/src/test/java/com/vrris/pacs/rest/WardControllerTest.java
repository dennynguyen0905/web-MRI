package com.vrris.pacs.rest;

import com.vrris.pacs.dao.DeviceDao;
import com.vrris.pacs.dao.ImagingOrderDao;
import com.vrris.pacs.dao.StudyDao;
import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.enums.OrderSource;
import com.vrris.pacs.enums.PatientClass;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.enums.SyncStatus;
import com.vrris.pacs.model.Department;
import com.vrris.pacs.model.Device;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.model.Study;
import com.vrris.pacs.support.AbstractBedIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * GET /wards (cây khoa lâm sàng) và bộ lọc vị trí của GET /studies trên MySQL thật.
 *
 * Dữ liệu: khoa CDHA có máy (KHÔNG phải khoa lâm sàng), khoa CC (buồng 101: 2 giường) và khoa NOI
 * (buồng 201: 2 giường). Bệnh nhân A: phiếu khoa CC không ghi buồng. Bệnh nhân B: phiếu khoa NOI ghi
 * buồng 201 / giường 201.1 nhưng ĐÃ CHUYỂN sang giường 101.2 (khoa CC) — vị trí hiện tại lấy từ
 * bed_assignment còn mở, không từ chữ trên phiếu.
 */
@Transactional
class WardControllerTest extends AbstractBedIntegrationTest {

    @Autowired
    private DeviceDao deviceDao;

    @Autowired
    private ImagingOrderDao imagingOrderDao;

    @Autowired
    private StudyDao studyDao;

    private Department capCuu;
    private Department noi;
    private String radiologist;

    @BeforeEach
    void seed() {
        Department cdha = saveDepartment("CDHA");
        saveDevice("CT01", cdha.getId());
        capCuu = saveDepartment("CC");
        noi = saveDepartment("NOI");
        saveRoom(capCuu.getId(), "101", 2);
        saveRoom(noi.getId(), "201", 2);
        ServiceItem ct = saveServiceItem("CT_SO_NAO");

        Patient a = savePatient("TEST0001");
        Patient b = savePatient("TEST0002");
        ImagingOrder orderA = saveOrder("PH20261222001", a.getId(), capCuu.getId(), null, null);
        ImagingOrder orderB = saveOrder("PH20261222002", b.getId(), noi.getId(), "201", "201.1");
        saveStudy("2026122200001", orderA.getId(), ct.getId(), StudyStatus.SCHEDULED);
        saveStudy("2026122200002", orderB.getId(), ct.getId(), StudyStatus.UNREAD);

        radiologist = token("bscdha", "RADIOLOGIST");
        // B đang nằm giường 101.2 của khoa Cấp cứu (xếp qua API thật, cập nhật is_occupied / is_full).
        assignBed(token("bslamsang", "CLINICIAN"), "101.2", b.getId());
        flushAndClear();
    }

    @Test
    void wards_chi_gom_khoa_lam_sang_kem_buong_giuong_va_so_giuong_co_nguoi() throws Exception {
        wards(null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].code").value("CC"))
                .andExpect(jsonPath("$[0].department_id").value(capCuu.getId()))
                .andExpect(jsonPath("$[0].room_count").value(1))
                .andExpect(jsonPath("$[0].bed_count").value(2))
                .andExpect(jsonPath("$[0].occupied_bed_count").value(1))
                .andExpect(jsonPath("$[0].rooms[0].code").value("101"))
                .andExpect(jsonPath("$[0].rooms[0].floor_no").value(1))
                .andExpect(jsonPath("$[0].rooms[0].is_full").value(false))
                .andExpect(jsonPath("$[0].rooms[0].beds[1].code").value("101.2"))
                .andExpect(jsonPath("$[0].rooms[0].beds[1].bed_no").value(2))
                .andExpect(jsonPath("$[0].rooms[0].beds[1].is_occupied").value(true))
                .andExpect(jsonPath("$[0].rooms[0].beds[0].is_occupied").value(false))
                .andExpect(jsonPath("$[1].code").value("NOI"))
                .andExpect(jsonPath("$[1].occupied_bed_count").value(0));
    }

    @Test
    void wards_dem_ca_theo_phieu_va_theo_vi_tri_dang_nam() throws Exception {
        wards(null)
                .andExpect(status().isOk())
                // CC: A (phiếu khoa CC) + B (đang nằm buồng của CC).
                .andExpect(jsonPath("$[0].study_count").value(2))
                .andExpect(jsonPath("$[0].rooms[0].study_count").value(1))
                .andExpect(jsonPath("$[0].rooms[0].beds[0].study_count").value(0))
                .andExpect(jsonPath("$[0].rooms[0].beds[1].study_count").value(1))
                // NOI: B theo phiếu (khoa NOI, buồng 201, giường 201.1).
                .andExpect(jsonPath("$[1].study_count").value(1))
                .andExpect(jsonPath("$[1].rooms[0].study_count").value(1))
                .andExpect(jsonPath("$[1].rooms[0].beds[0].study_count").value(1));
    }

    @Test
    void wards_ap_dung_bo_loc_worklist_tab_va_trang_thai() throws Exception {
        // Tab "Chờ" chỉ còn A (SCHEDULED).
        wards("PENDING")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].study_count").value(1))
                .andExpect(jsonPath("$[0].rooms[0].study_count").value(0))
                .andExpect(jsonPath("$[1].study_count").value(0));

        // Tab "Chờ" giao trạng thái UNREAD rỗng: mọi nút 0 ca, nhưng vẫn trả đủ cây.
        mockMvc.perform(get("/wards").param("tab", "PENDING").param("status", "UNREAD")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologist))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].study_count").value(0))
                .andExpect(jsonPath("$[0].bed_count").value(2));
    }

    @Test
    void wards_tra_400_khi_tab_sai_va_401_khi_khong_co_token() throws Exception {
        wards("KHONG_CO").andExpect(status().isBadRequest());
        mockMvc.perform(get("/wards")).andExpect(status().isUnauthorized());
    }

    @Test
    void worklist_loc_buong_giuong_khop_ca_benh_nhan_dang_nam_du_phieu_ghi_cho_khac() throws Exception {
        // B ghi buồng 201 trên phiếu nhưng đang nằm 101.2: lọc buồng 101 / giường 101.2 vẫn ra B.
        studies("room", "101").andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].accession_number").value("2026122200002"));
        studies("bed", "101.2").andExpect(jsonPath("$.total").value(1));
        // Theo phiếu vẫn khớp buồng 201.
        studies("room", "201").andExpect(jsonPath("$.total").value(1));
        // Cả khoa: A (phiếu khoa CC) + B (đang nằm buồng khoa CC).
        studies("ordering_department_id", capCuu.getId().toString()).andExpect(jsonPath("$.total").value(2));
        // Giường trống: không ca nào.
        studies("bed", "101.1").andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void tra_giuong_thi_khong_con_tinh_la_dang_nam() throws Exception {
        mockMvc.perform(post("/beds/" + bed("101.2").getId() + "/release")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + token("bslamsang", "CLINICIAN")))
                .andExpect(status().isOk());
        flushAndClear();

        studies("room", "101").andExpect(jsonPath("$.total").value(0));
        wards(null)
                .andExpect(jsonPath("$[0].study_count").value(1))
                .andExpect(jsonPath("$[0].occupied_bed_count").value(0));
    }

    private ResultActions wards(String tab) throws Exception {
        var request = get("/wards").header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologist);
        if (tab != null) {
            request = request.param("tab", tab);
        }
        return mockMvc.perform(request);
    }

    private ResultActions studies(String param, String value) throws Exception {
        return mockMvc.perform(get("/studies").param(param, value)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + radiologist))
                .andExpect(status().isOk());
    }

    private void assignBed(String token, String bedCode, Long patientId) {
        try {
            mockMvc.perform(post("/beds/" + bed(bedCode).getId() + "/assignments")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"patient_id\":" + patientId + "}"))
                    .andExpect(status().is2xxSuccessful());
        } catch (Exception ex) {
            throw new IllegalStateException(ex);
        }
    }

    private Device saveDevice(String code, Long departmentId) {
        Device device = new Device();
        device.setCode(code);
        device.setName("May " + code);
        device.setModality(Modality.CT);
        device.setDepartmentId(departmentId);
        device.setIsActive(true);
        return deviceDao.save(device);
    }

    private ImagingOrder saveOrder(String code, Long patientId, Long departmentId, String room, String bed) {
        ImagingOrder order = new ImagingOrder();
        order.setOrderCode(code);
        order.setPatientId(patientId);
        order.setSource(OrderSource.MANUAL);
        order.setSyncStatus(SyncStatus.NOT_SYNCED);
        order.setOrderingDepartmentId(departmentId);
        order.setOrderingDoctorName("BS Test");
        order.setPatientClass(room == null ? PatientClass.OUTPATIENT : PatientClass.INPATIENT);
        order.setRoom(room);
        order.setBed(bed);
        LocalDateTime now = LocalDateTime.now();
        order.setOrderedAt(now);
        order.setCreatedAt(now);
        order.setUpdatedAt(now);
        return imagingOrderDao.save(order);
    }

    private Study saveStudy(String accession, Long orderId, Long serviceItemId, StudyStatus status) {
        Study study = new Study();
        study.setAccessionNumber(accession);
        study.setOrderId(orderId);
        study.setServiceItemId(serviceItemId);
        study.setStatus(status);
        LocalDateTime now = LocalDateTime.now();
        study.setScheduledAt(now);
        study.setCreatedAt(now);
        study.setUpdatedAt(now);
        return studyDao.save(study);
    }
}
