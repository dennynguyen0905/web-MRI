package com.vrris.pacs.dao;

import com.vrris.pacs.model.BedAssignment;

import java.util.Optional;

public interface BedAssignmentDao extends BaseDao<BedAssignment, Long> {

    /** Dot nam dang mo (released_at IS NULL) cua giuong, doc kem khoa ghi. Toi da mot dong (UNIQUE open_bed_id). */
    Optional<BedAssignment> findOpenByBedIdForUpdate(Long bedId);

    /** Dot nam dang mo cua benh nhan, doc kem khoa ghi. Toi da mot dong (UNIQUE open_patient_id). */
    Optional<BedAssignment> findOpenByPatientIdForUpdate(Long patientId);

    /** Giuong benh nhan dang nam - truy van vo huong, KHONG khoa, khong dua entity vao persistence context. */
    Optional<Long> findOpenBedIdByPatientId(Long patientId);

    /**
     * Ghi xuong database ngay. Doi giuong phai dong dot cu (UPDATE released_at) TRUOC khi them dot moi
     * (INSERT); Hibernate mac dinh thuc thi INSERT truoc UPDATE nen se vi pham UNIQUE open_patient_id
     * neu khong flush o giua.
     */
    void flush();
}
