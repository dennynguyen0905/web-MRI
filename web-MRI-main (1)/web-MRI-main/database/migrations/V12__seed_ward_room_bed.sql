-- V12: seed DEMO danh mục buồng/giường (dữ liệu giả, 2026-12-05).
-- Chỉ là dữ liệu demo như V7/V8 -> test backend bỏ qua (support.SchemaMigrationsAfterSeedConfig.SEED_VERSIONS).
-- Nối theo department.code (không phụ thuộc id) cho các khoa lâm sàng seed ở V7: CC, NOI, NGOAI.
-- Giữ P101 / P102 của khoa NOI để khớp chỉ định demo trong V7 (imaging_order id 2, 3).

INSERT INTO ward_room (department_id, code, name, sort_order)
SELECT d.id, r.code, r.name, r.sort_order
FROM department d
JOIN (SELECT 'CC'    AS dept, 'CC01' AS code, 'Buồng cấp cứu 1'  AS name, 1 AS sort_order UNION ALL
      SELECT 'CC',          'CC02',         'Buồng cấp cứu 2',          2 UNION ALL
      SELECT 'NOI',         'P101',         'Buồng 101',                1 UNION ALL
      SELECT 'NOI',         'P102',         'Buồng 102',                2 UNION ALL
      SELECT 'NOI',         'P103',         'Buồng 103',                3 UNION ALL
      SELECT 'NGOAI',       'P201',         'Buồng 201',                1 UNION ALL
      SELECT 'NGOAI',       'P202',         'Buồng 202',                2) r
  ON r.dept = d.code;

-- Mỗi buồng 4 giường, mã '1'..'4' (khớp kiểu mã giường đã dùng trong V7).
INSERT INTO ward_bed (room_id, code, sort_order)
SELECT wr.id, b.code, b.sort_order
FROM ward_room wr
CROSS JOIN (SELECT '1' AS code, 1 AS sort_order UNION ALL
            SELECT '2', 2 UNION ALL
            SELECT '3', 3 UNION ALL
            SELECT '4', 4) b;
