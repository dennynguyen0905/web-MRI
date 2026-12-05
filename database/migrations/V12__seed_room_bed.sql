-- V12: dữ liệu demo buồng / giường theo quy tắc đặt tên mới (2026-12-04). Toàn bộ là dữ liệu giả.
-- Chạy SAU V7 (khoa id 6/7/8, bệnh nhân, chỉ định). Test backend bỏ qua file này như V7/V8
-- (support.SchemaMigrationsAfterSeedConfig.SEED_VERSIONS) và tự seed phần tối thiểu.
--
-- Bố trí giả (mã buồng duy nhất toàn viện nên mỗi khoa một dải tầng riêng):
--   Cấp cứu (id 6)       tầng 1  buồng 101, 102, 103        mỗi buồng 4 giường
--   Nội tổng hợp (id 7)  tầng 2  buồng 201, 202, 203, 204   mỗi buồng 4 giường
--   Ngoại tổng hợp (id 8) tầng 3 buồng 301, 302, 303        mỗi buồng 4 giường
-- Giường = <mã buồng>.<số>: 201.1 .. 201.4, ...

-- ---------------------------------------------------------------- Buồng
INSERT INTO room (code, floor_no, department_id) VALUES
    ('101', 1, 6), ('102', 1, 6), ('103', 1, 6),
    ('201', 2, 7), ('202', 2, 7), ('203', 2, 7), ('204', 2, 7),
    ('301', 3, 8), ('302', 3, 8), ('303', 3, 8);

-- ---------------------------------------------------------------- Giường (4 giường mỗi buồng)
INSERT INTO bed (room_id, code, bed_no)
SELECT r.id, CONCAT(r.code, '.', n.n), n.n
FROM room r
JOIN (SELECT 1 AS n UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4) n
ORDER BY r.code, n.n;

-- ---------------------------------------------------------------- Đổi dữ liệu cũ sang quy tắc mới
-- V7 (không được sửa) seed hai ca nội trú với buồng/giường gõ tay kiểu cũ: 'P101'/'3' và 'P102'/'1'.
-- Cả hai thuộc khoa Nội (id 7) nên chuyển sang buồng 201/202 của khoa Nội. Điều kiện WHERE khớp
-- đúng giá trị cũ để KHÔNG ghi đè dữ liệu người dùng đã sửa tay trên máy đã chạy V7.
UPDATE imaging_order SET room = '201', bed = '201.3' WHERE id = 2 AND room = 'P101' AND bed = '3';
UPDATE imaging_order SET room = '202', bed = '202.1' WHERE id = 3 AND room = 'P102' AND bed = '1';

-- Hai bệnh nhân nội trú đó đang nằm đúng các giường trên (xếp bởi tài khoản demo bslamsang).
INSERT INTO bed_assignment (bed_id, patient_id, visit_code, assigned_at, assigned_by)
SELECT b.id, o.patient_id, o.visit_code, o.ordered_at, (SELECT id FROM app_user WHERE username = 'bslamsang')
FROM imaging_order o
JOIN bed b ON b.code = o.bed
WHERE o.id IN (2, 3) AND o.patient_class = 'INPATIENT';

-- ---------------------------------------------------------------- Cờ lưu nhanh (tính lại từ bed_assignment)
UPDATE bed b
SET b.is_occupied = EXISTS (SELECT 1 FROM bed_assignment a WHERE a.bed_id = b.id AND a.released_at IS NULL);

-- Buồng "hết chỗ" khi có ít nhất một giường đang dùng và mọi giường đang dùng đều có người
-- (cùng định nghĩa với rule.RoomOccupancyRule.isFull).
UPDATE room r
SET r.is_full = CASE
    WHEN EXISTS (SELECT 1 FROM bed b WHERE b.room_id = r.id AND b.is_active = 1)
     AND NOT EXISTS (SELECT 1 FROM bed b WHERE b.room_id = r.id AND b.is_active = 1 AND b.is_occupied = 0)
    THEN 1 ELSE 0 END;
