package com.vrris.pacs.dao;

import com.vrris.pacs.model.Report;

import java.util.List;
import java.util.Optional;

public interface ReportDao extends BaseDao<Report, Long> {

    /** Báo cáo hiện hành của một ca chụp, tức bản có số version lớn nhất. */
    Optional<Report> findCurrentByStudyId(Long studyId);

    /**
     * Mọi phiên bản báo cáo của một ca, version lớn nhất trước.
     *
     * Mỗi phiên bản là một bản ghi riêng; bản cũ không bị sửa hay ghi đè.
     */
    List<Report> findAllByStudyId(Long studyId);
}
