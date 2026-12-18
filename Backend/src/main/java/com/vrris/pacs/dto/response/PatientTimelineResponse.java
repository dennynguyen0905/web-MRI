package com.vrris.pacs.dto.response;

import java.util.List;

/**
 * Hồ sơ / lịch sử khám của một bệnh nhân: thông tin bệnh nhân và các lần chỉ định chụp, MỚI NHẤT TRƯỚC.
 *
 * Mỗi phần tử của encounters là một chỉ định (imaging_order) kèm các ca chụp, báo cáo hiện hành của từng ca
 * và dữ liệu lâm sàng của chỉ định đó. Bệnh nhân chưa có chỉ định nào thì encounters là danh sách rỗng.
 */
public record PatientTimelineResponse(
        PatientResponse patient,
        List<PatientTimelineEncounter> encounters
) {
}
