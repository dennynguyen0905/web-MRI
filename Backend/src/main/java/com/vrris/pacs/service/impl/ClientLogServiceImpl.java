package com.vrris.pacs.service.impl;

import com.vrris.pacs.dto.request.ClientLogRequest;
import com.vrris.pacs.service.ClientLogService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import static com.vrris.pacs.service.impl.ServiceSupport.currentUsername;

/**
 * Ghi lỗi báo từ trình duyệt ra file, không vào DB nên không cần @Transactional/dao.
 *
 * Logger tên "com.vrris.pacs.clientlog" được route riêng vào {@code logs/client-errors.log}
 * (xem {@code logback-spring.xml}), tách khỏi log chạy chung của Spring Boot để dễ đọc lại.
 */
@Service
public class ClientLogServiceImpl implements ClientLogService {

    private static final Logger CLIENT_LOG = LoggerFactory.getLogger("com.vrris.pacs.clientlog");

    @Override
    public void record(ClientLogRequest request) {
        CLIENT_LOG.error("actor={} source={} study_id={} message={} detail={}",
                currentUsername(), request.source(), request.studyId(), request.message(), request.detail());
    }
}
