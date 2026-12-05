package com.vrris.pacs.service.impl;

import com.vrris.pacs.dao.DeviceDao;
import com.vrris.pacs.dto.response.DeviceResponse;
import com.vrris.pacs.enums.Modality;
import com.vrris.pacs.mapper.DeviceMapper;
import com.vrris.pacs.service.DeviceService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import static com.vrris.pacs.service.impl.ServiceSupport.parseEnumOrNull;

@Service
public class DeviceServiceImpl implements DeviceService {

    private final DeviceDao deviceDao;
    private final DeviceMapper deviceMapper;

    /** Khởi tạo với DAO và mapper của máy chụp. */
    public DeviceServiceImpl(DeviceDao deviceDao, DeviceMapper deviceMapper) {
        this.deviceDao = deviceDao;
        this.deviceMapper = deviceMapper;
    }

    /** Máy chụp, lọc theo khoa và modality khi có; modality sai thì trả lỗi 400. */
    @Override
    @Transactional(readOnly = true)
    public List<DeviceResponse> listDevices(Long departmentId, String modality) {
        Modality normalizedModality = parseEnumOrNull(modality, Modality.class, "modality");
        return deviceMapper.toResponseList(deviceDao.search(departmentId, normalizedModality));
    }
}
