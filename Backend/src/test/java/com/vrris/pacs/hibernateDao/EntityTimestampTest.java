package com.vrris.pacs.hibernateDao;

import com.vrris.pacs.dao.PatientDao;
import com.vrris.pacs.enums.DobPrecision;
import com.vrris.pacs.enums.Gender;
import com.vrris.pacs.model.Patient;
import com.vrris.pacs.support.AbstractIntegrationTest;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Khoa hanh vi cua {@code @PrePersist}/{@code @PreUpdate} tren model (them 2026-12-05).
 *
 * Truoc do moi service tu goi setCreatedAt/setUpdatedAt - quen mot cho la cot NOT NULL vo hoac
 * updated_at dung im. Nay entity tu dien, nen can test khoa lai 3 diem de khong ai "don dep" mat:
 * (1) khong set gi thi JPA dien ca hai cot; (2) co set san (test/seed dat moc rieng de kiem sap xep
 * theo created_at) thi KHONG bi ghi de; (3) sua ban ghi thi updated_at tu tang, created_at giu nguyen.
 *
 * Chay tren MySQL 8 that qua Testcontainers (R-05 quyet dinh 4) vi day la hanh vi cua tang JPA +
 * rang buoc NOT NULL cua schema, khong kiem duoc bang unit test.
 */
@Transactional
class EntityTimestampTest extends AbstractIntegrationTest {

    @Autowired
    private PatientDao patientDao;

    @Autowired
    private EntityManager entityManager;

    @Test
    void persist_khong_set_thoi_gian_thi_JPA_tu_dien_created_at_va_updated_at() {
        LocalDateTime truoc = LocalDateTime.now().minusSeconds(1);

        Patient saved = patientDao.save(newPatient("TS0001", "Benh nhan dau tien"));
        entityManager.flush();

        assertThat(saved.getCreatedAt()).isNotNull().isAfterOrEqualTo(truoc);
        assertThat(saved.getUpdatedAt()).isNotNull().isAfterOrEqualTo(truoc);
    }

    @Test
    void persist_co_san_moc_thoi_gian_thi_giu_nguyen_khong_bi_ghi_de() {
        LocalDateTime moc = LocalDateTime.of(2020, 1, 2, 3, 4, 5);

        Patient p = newPatient("TS0002", "Benh nhan co moc rieng");
        p.setCreatedAt(moc);
        p.setUpdatedAt(moc);
        Patient saved = patientDao.save(p);
        entityManager.flush();

        assertThat(saved.getCreatedAt()).isEqualTo(moc);
        assertThat(saved.getUpdatedAt()).isEqualTo(moc);
    }

    @Test
    void sua_ban_ghi_thi_updated_at_tu_tang_con_created_at_giu_nguyen() {
        LocalDateTime moc = LocalDateTime.of(2020, 1, 2, 3, 4, 5);
        Patient p = newPatient("TS0003", "Benh nhan bi sua");
        p.setCreatedAt(moc);
        p.setUpdatedAt(moc);
        Long id = patientDao.save(p).getId();
        entityManager.flush();
        entityManager.clear();

        Patient loaded = patientDao.findById(id).orElseThrow();
        loaded.setPhone("0900000000");
        patientDao.save(loaded);
        entityManager.flush();

        Patient sau = patientDao.findById(id).orElseThrow();
        assertThat(sau.getCreatedAt()).isEqualTo(moc);
        assertThat(sau.getUpdatedAt()).isAfter(moc);
    }

    private Patient newPatient(String code, String fullName) {
        Patient p = new Patient();
        p.setPatientCode(code);
        p.setFullName(fullName);
        p.setDobPrecision(DobPrecision.DAY);
        p.setGender(Gender.U);
        return p;
    }
}
