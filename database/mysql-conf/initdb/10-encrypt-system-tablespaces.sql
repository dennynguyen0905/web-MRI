-- Chạy MỘT LẦN khi MySQL khởi tạo volume mới (docker-entrypoint-initdb.d), dưới quyền root.
-- Mã hóa at rest: doc/09-bao-mat-toan-ven-du-lieu.md mục 5.4.
--
-- Schema ứng dụng (MYSQL_DATABASE) và mọi bảng Flyway tạo sau đó đã tự mã hóa nhờ
-- --default-table-encryption=ON trong docker-compose.yml. File này chỉ mã hóa nốt tablespace
-- hệ thống `mysql` (tài khoản, quyền...) mà tùy chọn đó không phủ tới.
-- `innodb_system` (ibdata1) KHÔNG mã hóa được trên MySQL Community (lỗi 3119) — xem doc/09 mục 5.4.
--
-- Volume CŨ (tạo trước khi bật mã hóa) không chạy file này: dùng database/tools/encrypt-existing-volume.sql.
-- Giữ khớp nội dung với ConfigMap mysql-encryption trong deploy/k8s/10-mysql.yaml.

ALTER TABLESPACE mysql ENCRYPTION = 'Y';
