-- V18: chỉ định lưu TÀI KHOẢN của bác sĩ chỉ định, không chỉ họ tên (2026-12-31).
--   * Lý do: quy tắc D34 (doc/06 mục 5) trước đây so ordering_doctor_name với app_user.full_name, nên hai bác sĩ
--     trùng họ tên xem và sửa được dữ liệu lâm sàng của nhau. Từ V18 so theo cột mới này.
--   * ordering_doctor_name giữ nguyên: vẫn dùng để hiển thị, in phiếu, và cho bác sĩ không có tài khoản (HIS).
--   * NULL = không biết chắc là tài khoản nào; khi đó KHÔNG bác sĩ lâm sàng nào xem được phần lâm sàng.
--   * Dữ liệu cũ: chỉ gán khi tên khớp ĐÚNG MỘT tài khoản CLINICIAN (kể cả tài khoản đã khóa). So bằng
--     utf8mb4_0900_bin vì collation mặc định của bảng coi "Lê" và "le" là một.
--   * Đây là migration SCHEMA (kèm một câu UPDATE dữ liệu có sẵn) nên KHÔNG thuộc SEED_VERSIONS của test backend.

ALTER TABLE imaging_order
    ADD COLUMN ordering_doctor_user_id BIGINT NULL
        COMMENT 'tài khoản bác sĩ chỉ định (D34); NULL nếu không xác định được' AFTER ordering_doctor_name,
    ADD KEY idx_imaging_order_doctor_user (ordering_doctor_user_id),
    ADD CONSTRAINT fk_imaging_order_doctor_user FOREIGN KEY (ordering_doctor_user_id) REFERENCES app_user (id);

UPDATE imaging_order o
    JOIN (SELECT u.full_name COLLATE utf8mb4_0900_bin AS doctor_name, MIN(u.id) AS user_id
          FROM app_user u
                   JOIN user_role ur ON ur.user_id = u.id
                   JOIN `role` r ON r.id = ur.role_id AND r.code = 'CLINICIAN'
          GROUP BY u.full_name COLLATE utf8mb4_0900_bin
          HAVING COUNT(DISTINCT u.id) = 1) d
    ON d.doctor_name = o.ordering_doctor_name COLLATE utf8mb4_0900_bin
SET o.ordering_doctor_user_id = d.user_id,
    o.updated_at              = o.updated_at;
