-- V11: danh mục buồng / giường + lịch sử giường bệnh nhân đang nằm (2026-12-04).
-- Nguồn: doc/02-erd.md mục 4.13 (bảng room, bed, bed_assignment) và doc/17-quan-ly-buong-giuong.md.
-- QUY TẮC: file đã vào main thì KHÔNG sửa nữa. Thay đổi schema = thêm file V12, V13, ... mới.
--
-- Vì sao có bảng này: trước V11, imaging_order.room / imaging_order.bed chỉ là chuỗi gõ tay
-- (VARCHAR(50)) nên bác sĩ gõ sai chính tả, buồng không thuộc khoa đã chọn, hai bệnh nhân cùng
-- một giường đều lưu được. Từ nay UI chọn khoa -> buồng -> giường từ danh mục này.
--
-- imaging_order.room / bed GIỮ NGUYÊN là chuỗi: đó là ảnh chụp (snapshot) tại lúc chỉ định, khớp
-- HL7 PV1-3 (doc/08 mục 131) và không vỡ khi sau này đổi tên buồng. Giá trị trong đó là MÃ buồng/
-- giường của hai bảng dưới đây.
--
-- QUY TẮC ĐẶT TÊN (một nguồn: doc/17 mục 2; kiểm lại ở rule.RoomBedNamingRule):
--   buồng   = <số tầng><số phòng viết đủ 2 chữ số>   tầng 1 phòng 3 -> 103, tầng 1 phòng 10 -> 110,
--                                                     tầng 11 phòng 3 -> 1103 (phòng 01..99)
--   giường  = <mã buồng>.<số giường>                  giường 2 buồng 103 -> 103.2, giường 10 -> 103.10
-- Viết đủ 2 chữ số cho số phòng để "111" không thể vừa là tầng 1 phòng 11 vừa là tầng 11 phòng 1.
-- MySQL >= 8.0.16 thực thi CHECK thật (bản dùng ở đây là 8.0.36 / 8.4.9).

CREATE TABLE room (
    id             BIGINT      NOT NULL AUTO_INCREMENT,
    code           VARCHAR(10) NOT NULL COMMENT 'mã buồng: tầng + số phòng 2 chữ số, ví dụ 103, 1103',
    floor_no       INT         NOT NULL COMMENT 'số tầng, suy ra từ code (code DIV 100)',
    department_id  BIGINT      NOT NULL COMMENT 'khoa quản lý buồng; mã buồng duy nhất toàn viện nên từ PV1-3 suy ra được khoa',
    is_active      TINYINT(1)  NOT NULL DEFAULT 1 COMMENT '0 = buồng ngừng dùng, không hiện trong danh sách chọn',
    is_full        TINYINT(1)  NOT NULL DEFAULT 0 COMMENT '1 = mọi giường đang dùng đều có người (rule.RoomOccupancyRule); bản lưu nhanh, tính lại từ bed_assignment',
    PRIMARY KEY (id),
    UNIQUE KEY uk_room_code (code),
    KEY idx_room_department (department_id),
    CONSTRAINT fk_room_department FOREIGN KEY (department_id) REFERENCES department (id),
    CONSTRAINT ck_room_code CHECK (code REGEXP '^[1-9][0-9]*(0[1-9]|[1-9][0-9])$'),
    CONSTRAINT ck_room_floor CHECK (CAST(code AS UNSIGNED) DIV 100 = floor_no)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE bed (
    id           BIGINT      NOT NULL AUTO_INCREMENT,
    room_id      BIGINT      NOT NULL,
    code         VARCHAR(16) NOT NULL COMMENT 'mã giường: <mã buồng>.<số giường>, ví dụ 103.2',
    bed_no       INT         NOT NULL COMMENT 'số giường trong buồng (phần sau dấu chấm của code)',
    is_active    TINYINT(1)  NOT NULL DEFAULT 1 COMMENT '0 = giường ngừng dùng (hỏng, bảo trì)',
    is_occupied  TINYINT(1)  NOT NULL DEFAULT 0 COMMENT '1 = đang có bệnh nhân; bản lưu nhanh của bed_assignment chưa trả (released_at IS NULL)',
    PRIMARY KEY (id),
    UNIQUE KEY uk_bed_code (code),
    UNIQUE KEY uk_bed_room_no (room_id, bed_no),
    CONSTRAINT fk_bed_room FOREIGN KEY (room_id) REFERENCES room (id),
    CONSTRAINT ck_bed_code CHECK (code REGEXP '^[1-9][0-9]*(0[1-9]|[1-9][0-9])[.][1-9][0-9]*$'),
    CONSTRAINT ck_bed_no CHECK (bed_no >= 1)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- Mỗi dòng = một đợt bệnh nhân nằm một giường. Chuyển giường = đóng dòng cũ (released_at) rồi mở
-- dòng mới, nên lịch sử giữ nguyên. is_occupied / is_full chỉ là cờ tính từ bảng này.
--
-- open_bed_id / open_patient_id là cột sinh tự động: bằng bed_id / patient_id khi đợt nằm còn mở
-- (released_at IS NULL), NULL khi đã đóng. UNIQUE trên hai cột này (MySQL cho phép nhiều NULL) buộc
-- "một giường chỉ có tối đa một người đang nằm" và "một bệnh nhân chỉ nằm tối đa một giường" ngay
-- ở database - hai bác sĩ cùng chọn giường trống cuối cùng thì chỉ một người thành công.
CREATE TABLE bed_assignment (
    id               BIGINT       NOT NULL AUTO_INCREMENT,
    bed_id           BIGINT       NOT NULL,
    patient_id       BIGINT       NOT NULL,
    visit_code       VARCHAR(50)  NULL COMMENT 'mã LSVV của đợt điều trị',
    assigned_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    assigned_by      BIGINT       NULL COMMENT 'app_user.id người xếp giường',
    released_at      DATETIME     NULL COMMENT 'NULL = bệnh nhân còn nằm',
    released_by      BIGINT       NULL COMMENT 'app_user.id người trả giường',
    open_bed_id      BIGINT GENERATED ALWAYS AS (IF(released_at IS NULL, bed_id, NULL)) STORED,
    open_patient_id  BIGINT GENERATED ALWAYS AS (IF(released_at IS NULL, patient_id, NULL)) STORED,
    PRIMARY KEY (id),
    UNIQUE KEY uk_bed_assignment_open_bed (open_bed_id),
    UNIQUE KEY uk_bed_assignment_open_patient (open_patient_id),
    KEY idx_bed_assignment_bed (bed_id),
    KEY idx_bed_assignment_patient (patient_id),
    CONSTRAINT fk_bed_assignment_bed FOREIGN KEY (bed_id) REFERENCES bed (id),
    CONSTRAINT fk_bed_assignment_patient FOREIGN KEY (patient_id) REFERENCES patient (id),
    CONSTRAINT fk_bed_assignment_assigned_by FOREIGN KEY (assigned_by) REFERENCES app_user (id),
    CONSTRAINT fk_bed_assignment_released_by FOREIGN KEY (released_by) REFERENCES app_user (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
