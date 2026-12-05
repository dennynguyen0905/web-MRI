package com.vrris.pacs.mapper;

import com.vrris.pacs.dto.response.DeviceResponse;
import com.vrris.pacs.model.Device;
import org.mapstruct.Mapper;

import java.util.List;

/**
 * Hai bên đều dùng cùng enum, nên MapStruct map theo tên hằng, không cần khai báo thêm.
 */
@Mapper(componentModel = "spring")
public interface DeviceMapper {

    DeviceResponse toResponse(Device device);

    List<DeviceResponse> toResponseList(List<Device> devices);
}
