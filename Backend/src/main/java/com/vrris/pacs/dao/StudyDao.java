package com.vrris.pacs.dao;

import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.enums.PatientClass;
import com.vrris.pacs.enums.StudyStatus;
import com.vrris.pacs.enums.WorklistTimeField;
import com.vrris.pacs.model.Study;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

public interface StudyDao extends BaseDao<Study, Long> {

    Optional<Study> findByAccessionNumber(String accessionNumber);

    /** Danh sach ca chup cua mot chi dinh (de ghep vao ImagingOrderResponse.studies). */
    List<Study> findByOrderId(Long orderId);

    /** Dung de sinh accession_number tiep theo trong ngay (rule.AccessionNumberGenerator). */
    long countByAccessionNumberStartingWith(String prefix);

    SearchResult search(SearchCriteria criteria);

    /**
     * IN-09 (GET /studies/status-counts): dem so ca theo tung gia tri status, ap dung CUNG bo dieu
     * kien loc voi search() TRU statuses/page/pageSize/sortField/ascending (khop mo ta openapi "ap
     * dung cung bo filter voi GET /studies, tru status va tab" - vi vay nhan FilterCriteria, khong
     * nhan SearchCriteria). Key cua map tra ve la gia tri status thuc co trong DB (co the rong neu khong
     * co ca nao khop) - service chiu trach nhiem dien du 0 cho cac gia tri enums.StudyStatus con thieu.
     */
    Map<StudyStatus, Long> countByStatus(FilterCriteria criteria);

    /**
     * Cac dieu kien loc dung chung cua worklist - CUNG mot bo cho search() va countByStatus()
     * (IN-07/IN-09). Tach rieng khoi SearchCriteria de hai truy van khong con nhan 11 tham so roi
     * va khong con hai nhanh code loc de lech nhau; SearchCriteria chi them phan status + phan
     * trang + sap xep.
     *
     * Tat ca danh sach null/rong = khong loc theo dieu kien do. deviceIds/departmentIds da duoc
     * service validate + chuan hoa truoc khi xuong day; departmentIds da duoc mo rong ca nhanh con
     * (rule.DepartmentTreeExpander) - DAO khong tu doan cay khoa.
     *
     * timeField (enums.WorklistTimeField) chon cot so sanh dateFrom/dateTo: SCHEDULED/COMPLETED
     * (tren Study) hoac ORDERED (tren ImagingOrder) - khop 3 lua chon TimeField cua FE
     * (Frontend/src/shared/lib/types.ts: SCHEDULED/ORDERED/COMPLETED).
     *
     * Loc theo department: khop ca nhanh ordering_department_id (cua imaging_order) VA nhanh
     * device.department_id (cua may thuc hien, neu co) - khop mo ta openapi "Khoa hoac nhom trong
     * cay khoa -> nhom -> may".
     */
    record FilterCriteria(Set<Long> departmentIds, List<Long> deviceIds, Modality modality,
                          PatientClass patientClass, String patientCode, String fullName, String visitCode,
                          String orderCode, WorklistTimeField timeField, LocalDateTime dateFrom,
                          LocalDateTime dateTo) {
    }

    /**
     * Worklist IN-07 (GET /studies rut gon): mot phan kha day du cua doc/api/openapi.yaml - con
     * thieu phan ghep ImagingOrder/Patient/ServiceItem/Device/Report vao tung hang tra ve
     * (WorklistRow day du) - response hien tai van la StudyResponse (xem Javadoc StudyController),
     * CHUA lam o day, ngoai pham vi IN-07 cho lan sua nay.
     *
     * statuses: null = khong loc theo trang thai, rong = khong khop dong nao (service tra rong khi
     * giao tab x status khong co phan tu chung, vi du tab=PENDING&amp;status=READ - truoc day rong
     * bi hieu nham la "khong loc" va tra ca worklist).
     *
     * sortField la ten field CUA ENTITY (vi du "scheduledAt", "patientCode") - service da doi ten
     * truoc khi goi xuong day (giong quy uoc dao.PatientDao.SearchCriteria).
     */
    record SearchCriteria(FilterCriteria filter, List<StudyStatus> statuses, int page, int pageSize,
                          String sortField, boolean ascending) {
    }

    record SearchResult(List<Study> items, long total) {
    }

}
