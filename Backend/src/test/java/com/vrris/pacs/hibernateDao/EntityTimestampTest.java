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
 * Khóa hành vi của {@code @PrePersist}/{@code @PreUpdate} trên model (thêm 2026-12-05).
 *
 * Trước đó mỗi service tự gọi setCreatedAt/setUpdatedAt - quên một chỗ là cột NOT NULL vỡ hoặc
 * updated_at đứng im. Nay entity tự điền, nên cần test khóa lại 3 điểm để không ai "dọn dẹp" mất:
 * (1) không set gì thì JPA điền cả hai cột; (2) có set sẵn (test/seed đặt mốc riêng để kiểm sắp xếp
 * theo created_at) thì KHÔNG bị ghi đè; (3) sửa bản ghi thì updated_at tự tăng, created_at giữ nguyên.
 *
 * Chạy trên MySQL 8 thật qua Testcontainers (R-05 quyết định 4) vì đây là hành vi của tầng JPA +
 * ràng buộc NOT NULL của schema, không kiểm được bằng unit test.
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
