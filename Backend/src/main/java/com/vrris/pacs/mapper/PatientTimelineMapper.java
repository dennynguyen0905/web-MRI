package com.vrris.pacs.mapper;

import com.fasterxml.jackson.databind.JsonNode;
import com.vrris.pacs.dto.response.PatientTimelineClinical;
import com.vrris.pacs.dto.response.PatientTimelineEncounter;
import com.vrris.pacs.dto.response.PatientTimelineReport;
import com.vrris.pacs.dto.response.PatientTimelineStudy;
import com.vrris.pacs.model.ClinicalSnapshot;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.model.Report;
import com.vrris.pacs.model.ServiceItem;
import com.vrris.pacs.model.Study;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;

import java.util.List;

/**
 * Map các phần của hồ sơ bệnh nhân (dòng thời gian). Phần ghép từ nhiều nguồn (tên khoa, dịch vụ, danh sách
 * ca chụp, payload đã parse) do service tra cứu theo lô rồi truyền vào, mapper không tự truy vấn.
 */
@Mapper(componentModel = "spring")
public interface PatientTimelineMapper {

    PatientTimelineReport toReport(Report report);

    /** serviceItem có thể null (dữ liệu lệch); khi đó modality và serviceName để trống, không ném lỗi. */
    @Mapping(target = "studyId", source = "study.id")
    @Mapping(target = "accessionNumber", source = "study.accessionNumber")
    @Mapping(target = "modality", source = "serviceItem.modality")
    @Mapping(target = "serviceName", source = "serviceItem.name")
    @Mapping(target = "status", source = "study.status")
    @Mapping(target = "scheduledAt", source = "study.scheduledAt")
    @Mapping(target = "completedAt", source = "study.completedAt")
    @Mapping(target = "report", source = "report")
    @Mapping(target = "hasImage", source = "hasImage")
    PatientTimelineStudy toStudy(Study study, ServiceItem serviceItem, PatientTimelineReport report, Boolean hasImage);

    @Mapping(target = "versionNo", source = "snapshot.versionNo")
    @Mapping(target = "source", source = "snapshot.source")
    @Mapping(target = "updatedAt", source = "snapshot.updatedAt")
    @Mapping(target = "updatedBy", source = "snapshot.updatedBy")
    @Mapping(target = "payload", source = "payload")
    PatientTimelineClinical toClinical(ClinicalSnapshot snapshot, JsonNode payload);

    @Mapping(target = "orderId", source = "order.id")
    @Mapping(target = "orderCode", source = "order.orderCode")
    @Mapping(target = "visitCode", source = "order.visitCode")
    @Mapping(target = "orderedAt", source = "order.orderedAt")
    @Mapping(target = "patientClass", source = "order.patientClass")
    @Mapping(target = "orderingDepartmentName", source = "orderingDepartmentName")
    @Mapping(target = "orderingDoctorName", source = "order.orderingDoctorName")
    @Mapping(target = "clinicalDiagnosis", source = "order.clinicalDiagnosis")
    @Mapping(target = "room", source = "order.room")
    @Mapping(target = "bed", source = "order.bed")
    @Mapping(target = "studies", source = "studies")
    @Mapping(target = "clinical", source = "clinical")
    @Mapping(target = "clinicalRestricted", source = "clinicalRestricted")
    PatientTimelineEncounter toEncounter(ImagingOrder order, String orderingDepartmentName,
                                         List<PatientTimelineStudy> studies, PatientTimelineClinical clinical,
                                         boolean clinicalRestricted);
}
