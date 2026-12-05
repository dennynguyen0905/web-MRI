package com.vrris.pacs.integration.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.vrris.pacs.integration.HisGateway;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Bản giả lập của cổng HIS, đọc từ một file JSON tĩnh.
 *
 * Đọc toàn bộ file MỘT lần lúc khởi tạo bean, vì dữ liệu không đổi trong lúc backend chạy.
 *
 * Dùng ObjectMapper RIÊNG, không dùng bean Jackson mặc định của Spring: file này viết tên field theo
 * camelCase đúng như tên field Java, còn bean của Spring đang cấu hình snake_case cho API. Dùng chung
 * sẽ không đọc được field nào và mọi giá trị đều null. Đây là dữ liệu nội bộ của bản giả lập, không
 * phải payload API, nên không cần theo quy ước JSON của API.
 */
@Component
public class JsonFileHisGateway implements HisGateway {

    private static final Logger log = LoggerFactory.getLogger(JsonFileHisGateway.class);

    private final Map<String, HisOrderSnapshot> ordersByHisOrderId;

    public JsonFileHisGateway(
            ResourceLoader resourceLoader,
            @Value("${app.his.mock-data-path:classpath:his-mock/his-orders.json}") String mockDataPath) {
        this.ordersByHisOrderId = load(resourceLoader, mockDataPath);
    }

    @Override
    public Optional<HisOrderSnapshot> findOrder(String hisOrderId) {
        if (hisOrderId == null) {
            return Optional.empty();
        }
        return Optional.ofNullable(ordersByHisOrderId.get(hisOrderId));
    }

    private static Map<String, HisOrderSnapshot> load(ResourceLoader resourceLoader, String mockDataPath) {
        Resource resource = resourceLoader.getResource(mockDataPath);
        if (!resource.exists()) {
            log.warn("JsonFileHisGateway: khong tim thay file du lieu gia lap '{}' - moi findOrder() se tra "
                    + "Optional.empty() (giong hanh vi khung cu truoc 2026-11-05)", mockDataPath);
            return Collections.emptyMap();
        }
        ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule());
        try (InputStream in = resource.getInputStream()) {
            List<HisOrderSnapshot> snapshots = mapper.readValue(
                    in, mapper.getTypeFactory().constructCollectionType(List.class, HisOrderSnapshot.class));
            Map<String, HisOrderSnapshot> byId = new HashMap<>();
            for (HisOrderSnapshot snapshot : snapshots) {
                byId.put(snapshot.hisOrderId(), snapshot);
            }
            log.info("JsonFileHisGateway: nap {} ban ghi gia lap tu '{}'", byId.size(), mockDataPath);
            return Collections.unmodifiableMap(byId);
        } catch (IOException e) {
            // Chỉ ghi log và coi như rỗng, để một file dữ liệu mẫu bị lỗi không làm backend không khởi
            // động được. Việc tách riêng một exception cho lỗi đọc file, khác với "không tìm thấy bản
            // ghi", vẫn CHƯA làm.
            log.warn("JsonFileHisGateway: loi doc file du lieu gia lap '{}' - moi findOrder() se tra "
                    + "Optional.empty()", mockDataPath, e);
            return Collections.emptyMap();
        }
    }
}
