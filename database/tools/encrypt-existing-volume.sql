-- Mã hóa at rest cho volume MySQL CŨ (tạo trước khi docker-compose.yml bật mã hóa), giữ nguyên dữ liệu.
-- Nguồn quyết định: doc/09-bao-mat-toan-ven-du-lieu.md mục 5.4. Volume mới không cần file này.
--
-- Điều kiện: container đã chạy lại với cấu hình mới (keyring đã nạp). Kiểm tra:
--   SELECT * FROM performance_schema.keyring_component_status;   -- Component_status = Active
--
-- Chạy bằng root, CHỌN SẴN database ứng dụng (từ thư mục database/, PowerShell hay Git Bash đều được):
--   docker exec -i vr-ris-mysql mysql -uroot -proot_dev_pw vr_ris < tools/encrypt-existing-volume.sql
--
-- Chạy lại nhiều lần không sao: bảng đã mã hóa thì bỏ qua.
-- Cách khác, nếu không cần giữ dữ liệu đang có: docker compose down -v && docker compose up -d
-- (Flyway nạp lại seed, mọi bảng tự mã hóa ngay từ đầu).

ALTER TABLESPACE mysql ENCRYPTION = 'Y';
-- Không ghi tên schema: áp vào database đang chọn (câu này không chạy được trong prepared statement).
ALTER SCHEMA DEFAULT ENCRYPTION = 'Y';

DROP PROCEDURE IF EXISTS tmp_encrypt_existing_volume;

DELIMITER $$
CREATE PROCEDURE tmp_encrypt_existing_volume()
BEGIN
    DECLARE v_db VARCHAR(64) DEFAULT DATABASE();
    DECLARE v_table VARCHAR(64);
    DECLARE v_done INT DEFAULT 0;
    DECLARE cur CURSOR FOR
        SELECT t.table_name
        FROM information_schema.tables t
        WHERE t.table_schema = v_db
          AND t.table_type = 'BASE TABLE'
          AND t.create_options NOT LIKE '%ENCRYPTION=''Y''%';
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;

    IF v_db IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Chua chon database: them ten database (vd vr_ris) vao lenh mysql';
    END IF;

    OPEN cur;
    read_loop: LOOP
        FETCH cur INTO v_table;
        IF v_done = 1 THEN LEAVE read_loop; END IF;
        SET @sql = CONCAT('ALTER TABLE `', v_db, '`.`', v_table, '` ENCRYPTION = ''Y''');
        PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
    END LOOP;
    CLOSE cur;
END$$
DELIMITER ;

CALL tmp_encrypt_existing_volume();
DROP PROCEDURE tmp_encrypt_existing_volume;

-- Binlog cũ ghi lại mọi INSERT seed dưới dạng thô: chuyển sang file binlog mới (đã mã hóa) rồi xóa file cũ.
FLUSH BINARY LOGS;
PURGE BINARY LOGS BEFORE NOW();

-- Kết quả: mọi dòng phải có ENCRYPTION='Y'.
SELECT table_name, create_options
FROM information_schema.tables
WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'
ORDER BY table_name;
