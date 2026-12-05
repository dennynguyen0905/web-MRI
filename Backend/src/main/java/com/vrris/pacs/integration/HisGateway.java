package com.vrris.pacs.integration;

import com.vrris.pacs.enums.DobPrecision;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Optional;

/**
 * Cổng vào dữ liệu từ HIS.
 *
 * Trong phạm vi đồ án chỉ có một bản cài giả lập đọc từ file JSON tĩnh; bản thật nói HL7 v2 qua MLLP
 * nằm ngoài phạm vi.
 *
 * Tên các field của HisOrderSnapshot giữ đúng theo đặc tả HL7 (ORC, PID, PV1, OBR) — không tự đổi.
 */
public interface HisGateway {

    Optional<HisOrderSnapshot> findOrder(String hisOrderId);

    /**
     * Ảnh dữ liệu một chỉ định bên HIS, dùng cho quy tắc đối chiếu HIS với RIS.
     *
     * KHÔNG phải entity JPA: đây là kiểu riêng của tầng integration. Việc đối chiếu và map sang model
     * thuộc tầng service.
     */
    record HisOrderSnapshot(
            String hisOrderId,          // ORC-2
            String patientCode,         // PID-3 (PI)
            String socialInsuranceNo,   // PID-3 (BHXH), nullable
            String fullName,            // PID-5, da ghep
            LocalDate dateOfBirth,      // PID-7, nullable
            DobPrecision dobPrecision,  // suy tu do dai PID-7
            String gender,              // PID-8, da chuan hoa M|F|O|U
            String address,             // PID-11, nullable
            String phone,               // PID-13, nullable
            String visitCode,           // PV1-19, nullable
            String patientClass,        // PV1-2, da chuan hoa INPATIENT|OUTPATIENT
            String pointOfCare,         // PV1-3 component 1 - ma khoa (department.code), nullable
            String room,                // PV1-3 component 2, nullable
            String bed,                 // PV1-3 component 3, nullable
            String orderingDoctorName,  // PV1-8
            String clinicalDiagnosis,   // OBR-31, nullable
            String serviceItemCode,     // OBR-4 component 1 - tra service_item theo code nay
            LocalDateTime scheduledAt,  // OBR-6
            String messageControlId     // MSH-10 - danh cho kiem idempotency sau nay (H-03)
    ) {
    }
}
