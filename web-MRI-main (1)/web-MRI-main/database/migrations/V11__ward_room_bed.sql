-- V11: danh mục buồng bệnh (ward_room) và giường bệnh (ward_bed) theo khoa (2026-12-05).
--
-- Lý do: form "Thêm ca chụp" bắt người dùng gõ tay buồng/giường (imaging_order.room / bed là
-- VARCHAR tự do, V3) -> gõ sai, không thống nhất. Từ nay Frontend chọn từ danh mục này qua
-- GET /rooms (mỗi buồng kèm danh sách giường), lọc theo khoa chỉ định.
--
-- imaging_order.room / bed GIỮ NGUYÊN là chuỗi (lưu ward_room.code / ward_bed.code), KHÔNG đổi
-- thành khóa ngoại: chỉ định từ HIS (PV1-3, doc/08-hl7-message-spec.md) có thể mang mã buồng/giường
-- chưa có trong danh mục RIS, và dữ liệu cũ phải đọc được như trước.
--
-- Cũng dùng bảng daily_sequence (V9) cho mã bệnh nhân tự sinh: seq_key 'PAT:BN<YYYYMMDD>'
-- (rule.PatientCodeGenerator). Không cần thay đổi schema cho việc đó.

CREATE TABLE ward_room (
    id             BIGINT       NOT NULL AUTO_INCREMENT,
    department_id  BIGINT       NOT NULL COMMENT 'khoa sở hữu buồng',
    code           VARCHAR(50)  NOT NULL COMMENT 'mã buồng, ghi vào imaging_order.room',
    name           VARCHAR(255) NOT NULL,
    sort_order     INT          NOT NULL DEFAULT 0,
    is_active      TINYINT(1)   NOT NULL DEFAULT 1,
    PRIMARY KEY (id),
    UNIQUE KEY uk_ward_room_dept_code (department_id, code),
    CONSTRAINT fk_ward_room_department FOREIGN KEY (department_id) REFERENCES department (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE ward_bed (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    room_id     BIGINT       NOT NULL,
    code        VARCHAR(50)  NOT NULL COMMENT 'mã giường, ghi vào imaging_order.bed',
    sort_order  INT          NOT NULL DEFAULT 0,
    is_active   TINYINT(1)   NOT NULL DEFAULT 1,
    PRIMARY KEY (id),
    UNIQUE KEY uk_ward_bed_room_code (room_id, code),
    CONSTRAINT fk_ward_bed_room FOREIGN KEY (room_id) REFERENCES ward_room (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
