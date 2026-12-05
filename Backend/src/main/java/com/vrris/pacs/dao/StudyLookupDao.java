package com.vrris.pacs.dao;

import com.vrris.pacs.model.Report;

import java.util.Collection;
import java.util.List;

/**
 * Truy vấn theo lô cho luồng ca chụp: xuất CSV worklist, kiểm trùng study_instance_uid.
 *
 * Mục đích là tránh N+1 khi cần ghép chỉ định, bệnh nhân, dịch vụ, máy và báo cáo cho nhiều ca cùng lúc.
 */
public interface StudyLookupDao {

    /** Nạp nhiều entity cùng loại theo id trong MỘT truy vấn; danh sách id rỗng thì không truy vấn. */
    <T> List<T> findAllByIds(Class<T> entityType, Collection<Long> ids);

    /** Báo cáo hiện hành của từng ca trong danh sách, bằng một truy vấn. */
    List<Report> findCurrentReportsByStudyIds(Collection<Long> studyIds);

    /** Đã có ca chụp KHÁC dùng study_instance_uid này hay chưa. */
    boolean existsOtherStudyWithInstanceUid(String studyInstanceUid, Long excludeStudyId);
}
