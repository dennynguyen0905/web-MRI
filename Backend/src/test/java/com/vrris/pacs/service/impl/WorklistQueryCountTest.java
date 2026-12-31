package com.vrris.pacs.service.impl;

import com.vrris.pacs.dto.request.WorklistFilterRequest;
import com.vrris.pacs.dto.response.StudyPageResponse;
import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.service.StudyService;
import com.vrris.pacs.support.AbstractBedIntegrationTest;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.assertj.core.api.Assertions.assertThat;

/** Số câu SQL của worklist không được tăng theo số dòng trên trang (không N+1). */
class WorklistQueryCountTest extends AbstractBedIntegrationTest {

    private static final int STUDY_COUNT = 6;

    @Autowired
    private StudyService studyService;
    @Autowired
    private EntityManagerFactory entityManagerFactory;

    private Statistics statistics;

    @BeforeEach
    void setUp() {
        Long departmentId = saveDepartment("K_NPLUS1").getId();
        ServiceItem service = saveServiceItem("CT_NPLUS1");
        assertThat(service.getModality()).isEqualTo(Modality.CT);
        for (int i = 1; i <= STUDY_COUNT; i++) {
            Long patientId = savePatient("BNNPLUS" + i).getId();
            entityManager.flush();
            jdbcTemplate.update("INSERT INTO imaging_order (order_code, patient_id, ordering_department_id, "
                    + "ordering_doctor_name, patient_class, source, sync_status, ordered_at) "
                    + "VALUES (?, ?, ?, 'BS Gia Lap', 'OUTPATIENT', 'MANUAL', 'NOT_SYNCED', NOW())",
                    "ORDNPLUS" + i, patientId, departmentId);
            Long orderId = jdbcTemplate.queryForObject("SELECT id FROM imaging_order WHERE order_code = ?",
                    Long.class, "ORDNPLUS" + i);
            jdbcTemplate.update("INSERT INTO study (accession_number, order_id, service_item_id, status, scheduled_at) "
                    + "VALUES (?, ?, ?, 'SCHEDULED', NOW())", "ACCNPLUS" + i, orderId, service.getId());
        }
        flushAndClear();
        statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.setStatisticsEnabled(true);
    }

    @AfterEach
    void tearDown() {
        statistics.setStatisticsEnabled(false);
    }

    @Test
    void so_cau_sql_khong_doi_khi_trang_co_nhieu_dong_hon() {
        long forTwoRows = countStatements(2);
        long forAllRows = countStatements(STUDY_COUNT);

        assertThat(forAllRows).isEqualTo(forTwoRows);
    }

    private long countStatements(int pageSize) {
        entityManager.clear();
        statistics.clear();
        StudyPageResponse page = studyService.search(new WorklistFilterRequest(null, null, null, null, null, null, null,
                null, null, "BNNPLUS", null, null, null), 1, pageSize, null);
        assertThat(page.items()).hasSize(pageSize)
                .allSatisfy(item -> {
                    assertThat(item.patient().patientCode()).startsWith("BNNPLUS");
                    assertThat(item.order().orderCode()).startsWith("ORDNPLUS");
                    assertThat(item.department().code()).isEqualTo("K_NPLUS1");
                    assertThat(item.serviceItem().code()).isEqualTo("CT_NPLUS1");
                });
        return statistics.getPrepareStatementCount();
    }
}
