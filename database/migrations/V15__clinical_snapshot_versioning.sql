-- V15: cho phép SỬA thông tin lâm sàng và lưu LỊCH SỬ PHIÊN BẢN (2026-12-11).
--   * clinical_snapshot thêm version_no (số phiên bản hiện hành, bắt đầu 1), row_version (khóa lạc quan Hibernate
--     @Version, cùng quy ước V9), updated_at, updated_by. Cột source nới thành SEED|HIS|MANUAL
--     (MANUAL = có người nhập/sửa trong RIS).
--   * Bảng mới clinical_snapshot_version: mỗi lần sửa ghi một dòng chứa TOÀN BỘ payload của phiên bản đó, để xem
--     lại và khôi phục. Mọi snapshot đã có được ghi sẵn thành phiên bản 1 (bản gốc) ngay trong migration này.
--   * Đây là migration SCHEMA (kèm một câu INSERT ... SELECT sao dữ liệu có sẵn) nên KHÔNG thuộc SEED_VERSIONS:
--     test backend vẫn chạy file này, trên bảng rỗng thì câu INSERT không làm gì.
-- Không sửa V6. Nguồn nghiệp vụ: doc/01-scope.md mục 3.3, cột/bảng: doc/02-erd.md.

ALTER TABLE clinical_snapshot
    ADD COLUMN version_no  INT          NOT NULL DEFAULT 1 COMMENT 'số phiên bản hiện hành, +1 mỗi lần sửa',
    ADD COLUMN row_version BIGINT       NOT NULL DEFAULT 0 COMMENT 'khóa lạc quan (Hibernate @Version)',
    ADD COLUMN updated_at  DATETIME     NULL COMMENT 'lần sửa gần nhất trong RIS; NULL nếu chưa ai sửa',
    ADD COLUMN updated_by  VARCHAR(100) NULL COMMENT 'username người sửa gần nhất';

ALTER TABLE clinical_snapshot
    MODIFY COLUMN source VARCHAR(10) NOT NULL DEFAULT 'SEED' COMMENT 'SEED|HIS|MANUAL';

CREATE TABLE clinical_snapshot_version (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    snapshot_id BIGINT       NOT NULL,
    version_no  INT          NOT NULL,
    payload     JSON         NOT NULL COMMENT 'toàn bộ payload của phiên bản này',
    source      VARCHAR(10)  NOT NULL COMMENT 'SEED|HIS|MANUAL tại thời điểm ghi phiên bản',
    edited_at   DATETIME     NOT NULL,
    edited_by   VARCHAR(100) NULL COMMENT 'username; NULL với bản gốc nạp sẵn',
    change_note VARCHAR(500) NULL COMMENT 'ghi chú của người sửa',
    PRIMARY KEY (id),
    UNIQUE KEY uk_clinical_snapshot_version (snapshot_id, version_no),
    CONSTRAINT fk_clinical_snapshot_version_snapshot FOREIGN KEY (snapshot_id) REFERENCES clinical_snapshot (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- Bản gốc của mọi snapshot đã có = phiên bản 1.
INSERT INTO clinical_snapshot_version (snapshot_id, version_no, payload, source, edited_at, edited_by, change_note)
SELECT id, 1, payload, source, fetched_at, NULL, 'Bản gốc'
FROM clinical_snapshot;
