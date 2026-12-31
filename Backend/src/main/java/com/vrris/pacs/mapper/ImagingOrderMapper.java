package com.vrris.pacs.mapper;

import com.vrris.pacs.dto.request.ImagingOrderCreateRequest;
import com.vrris.pacs.dto.request.ImagingOrderUpdateRequest;
import com.vrris.pacs.dto.response.ImagingOrderResponse;
import com.vrris.pacs.dto.response.StudyResponse;
import com.vrris.pacs.model.ImagingOrder;
import com.vrris.pacs.rule.HospitalTime;
import org.mapstruct.BeanMapping;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.MappingTarget;
import org.mapstruct.NullValuePropertyMappingStrategy;

import java.util.List;

/** Map chỉ định giữa entity và DTO. Các trường enum được MapStruct map theo tên. */
@Mapper(componentModel = "spring", imports = HospitalTime.class)
public interface ImagingOrderMapper {

    /**
     * Một chỗ duy nhất dựng ImagingOrderResponse, thay cho việc trước đây hai service chép tay 17 trường.
     *
     * Danh sách ca chụp do service lấy rồi truyền vào.
     */
    @Mapping(target = "studies", source = "studies")
    @Mapping(target = "orderedAtUtc", expression = "java(HospitalTime.toInstant(order.getOrderedAt()))")
    ImagingOrderResponse toResponse(ImagingOrder order, List<StudyResponse> studies);

    @Mapping(target = "id", ignore = true)
    @Mapping(target = "orderCode", ignore = true)
    @Mapping(target = "source", ignore = true)
    @Mapping(target = "hisOrderId", ignore = true)
    @Mapping(target = "syncStatus", ignore = true)
    @Mapping(target = "orderedAt", ignore = true)
    @Mapping(target = "createdAt", ignore = true)
    @Mapping(target = "updatedAt", ignore = true)
    @Mapping(target = "rowVersion", ignore = true)
    @Mapping(target = "orderingDoctorUserId", ignore = true)
    ImagingOrder toEntity(ImagingOrderCreateRequest request);

    @BeanMapping(nullValuePropertyMappingStrategy = NullValuePropertyMappingStrategy.IGNORE)
    @Mapping(target = "id", ignore = true)
    @Mapping(target = "orderCode", ignore = true)
    @Mapping(target = "patientId", ignore = true)
    @Mapping(target = "source", ignore = true)
    @Mapping(target = "hisOrderId", ignore = true)
    @Mapping(target = "syncStatus", ignore = true)
    @Mapping(target = "orderedAt", ignore = true)
    @Mapping(target = "createdAt", ignore = true)
    @Mapping(target = "updatedAt", ignore = true)
    @Mapping(target = "rowVersion", ignore = true)
    @Mapping(target = "orderingDoctorUserId", ignore = true)
    void updateEntityFromRequest(ImagingOrderUpdateRequest request, @MappingTarget ImagingOrder order);
}
