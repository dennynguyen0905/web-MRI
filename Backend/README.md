# Backend VR-RIS PACS

Spring Boot 3.5 (Java 21, Maven). **65 endpoint trên 18 controller** (đếm ngày 2026-12-26, khớp
`doc/api/openapi.yaml` v0.3), có JWT + phân quyền bằng `@PreAuthorize`, audit log ghi bằng AOP, DAO
Hibernate tự viết (không dùng Spring Data JPA).

> Muốn hiểu toàn bộ backend — từng tầng, từng class, từng hàm, kèm 3 luồng end-to-end và bảng mã
> lỗi — đọc `HUONG-DAN-DOC-CODE-BACKEND.md`. File này nằm trong `Backend/.gitignore` nên **không có
> trên GitHub**, chỉ có ở máy đã tạo ra nó.

## Chạy

1. Bật database trước (xem `database/README.md`):

   ```bash
   cd database
   docker compose up -d
   ```

2. Chạy backend:

   ```bash
   cd Backend
   mvn spring-boot:run
   ```

Mặc định đọc `src/main/resources/application.yml`: nối MySQL ở `localhost:3308/vr_ris`
(user `ris` / `ris_dev_pw`, khớp `database/README.md`), serve ở `http://localhost:8081/api/v1`.

Swagger UI: `http://localhost:8081/api/v1/swagger-ui.html`.

### Build và test

```bash
mvn verify      # cần bật Docker Desktop: test tầng DAO dùng Testcontainers (MySQL 8)
```

Lần chạy đầy đủ gần nhất: **885/885 test xanh** (2026-12-25). Trong đó có 13 test ArchUnit
(`LayeredArchitectureTest`) kiểm hướng phụ thuộc giữa các tầng — **ArchUnit đỏ là build đỏ**.
`mvn verify` còn chạy Spotless, Checkstyle và JaCoCo (`doc/18`).

### Biến môi trường

| Biến | Mặc định | Dùng để |
|---|---|---|
| `APP_SECURITY_JWT_SECRET` | khóa dev trong `application.yml` | Khóa ký JWT, dài từ 32 byte. **Ngoài môi trường dev phải truyền từ Kubernetes Secret**, không để lại trong file commit vào git |
| `APP_SECURITY_JWT_EXPIRATION_MINUTES` | `15` | Thời hạn access token. Hai file compose demo đặt `480` |
| `APP_CORS_ALLOWED_ORIGINS` | các origin `localhost` / `127.0.0.1` | Chỉ cần khi trình duyệt gọi thẳng backend; bản có nginx thì cùng origin |
| `APP_OHIF_BASE_URL` | `http://127.0.0.1:8899` | Base URL của OHIF Viewer, dùng dựng deep-link xem ảnh (Compose đặt `/api/xem-anh`, k8s đặt `http://localhost:8043`) |
| `APP_PACS_BASE_URL` | `http://localhost:8042` | REST của Orthanc, dùng khi tải ảnh lên |
| `APP_PACS_USERNAME` / `APP_PACS_PASSWORD` | rỗng | Basic auth tới Orthanc; bắt buộc ở profile `prod` |

Các profile: mặc định (dev), `k8s` (backend tự chạy Flyway, cổng 8080), `prod` (chồng lên `k8s`:
thiếu secret hoặc còn giá trị dev thì **không khởi động**, tắt Swagger — `doc/19` mục 3).

Frontend lúc dev chạy ở cổng 5173 và gọi trực tiếp backend, nên CORS mở sẵn cho origin đó
(`app.cors.allowed-origins`).

## Nhóm endpoint đã làm

| Nhóm | Đường dẫn gốc | Nội dung |
|---|---|---|
| `auth` | `/auth` | Đăng nhập, đăng xuất, người dùng hiện tại |
| `reference-data` | `/departments`, `/devices`, `/service-items`, `/rooms` | Cây khoa, máy chụp, danh mục dịch vụ, buồng và giường (chỉ mục đang dùng) |
| `patients` | `/patients` | Tìm, xem, tạo, sửa bệnh nhân; lịch sử khám (`/timeline`); xuất CSV; ghi nhận lần xuất/in |
| `imaging-orders` | `/imaging-orders` | Chỉ định chụp, dữ liệu lâm sàng có phiên bản, thêm ca chụp vào chỉ định |
| `studies` | `/studies` | Worklist, đếm theo trạng thái, chi tiết ca, sửa ca, chuyển trạng thái, lịch sử, tải ảnh lên PACS, link xem ảnh, xuất CSV |
| `reports` | `/studies/{studyId}/reports` | Các phiên bản báo cáo, báo cáo hiện hành, lưu nháp |
| `beds` | `/beds` | Xếp, chuyển, trả giường |
| `identity-conflicts` | `/identity-conflicts` | Lệch dữ liệu giữa HIS và RIS: danh sách, chi tiết, xử lý |
| `printing` | `/patients/{patientId}` | Tải phiếu kết quả dạng PDF, ghi nhận lần in |
| `audit-logs` | `/audit-logs` | Nhật ký truy vết hệ thống |
| `admin-catalogs` | `/admin/departments`, `/admin/devices`, `/admin/service-items`, `/admin/rooms`, `/admin/beds` | Quản trị danh mục, gồm cả mục đã ngừng dùng |
| `admin-users` | `/admin/users` | Tài khoản, vai trò, khóa/mở, đặt lại mật khẩu |
| `client-logs` | `/client-logs` | Nhận lỗi phía trình duyệt, ghi ra `logs/client-errors.log` |

Response JSON dùng `snake_case` đúng tên cột trong `doc/02-erd.md`, và chỉ trả đúng field có trong
contract — entity có thêm vài cột nội bộ (`is_active`, `station_name`…) nên không trả ra ngoài.
Danh mục chỉ trả hàng có `is_active = true`.

## Chưa làm

- **Thu hồi token.** Vai trò nằm trong JWT nên khóa tài khoản hay đổi vai trò chỉ có hiệu lực khi
  token cũ hết hạn (15 phút; 480 phút ở hai file compose demo). Chưa có refresh token (`doc/09` mục 1.1).
- **Audit cho `/admin/**` danh mục.** `AdminCatalogServiceImpl` chưa gắn `@Audited`, trong khi
  `GET /admin/rooms` trả tên và mã của người đang nằm. Phát hiện khi review 2026-12-25, chưa sửa.
- **Pipeline tự phát hiện lệch dữ liệu** lúc đồng bộ chỉ định từ HIS; hiện chỉ đọc và xử lý những
  dòng `identity_conflict` đã có.
- **Cổng HIS thật.** Chỉ có bản giả lập đọc từ file JSON tĩnh (`JsonFileHisGateway`); bản HL7 v2
  qua MLLP nằm ngoài phạm vi.

## Migration chạy ở đâu

- Dev: container Flyway của `database/docker-compose.yml`; backend đặt `spring.flyway.enabled=false`
  và `ddl-auto=none` để không tạo hay sửa schema trùng.
- Profile `k8s` (cụm demo): backend tự chạy Flyway lúc khởi động.
- Staging/production: initContainer `db-migrate` (image `ris-migrations`) chạy trước backend, bằng user có quyền DDL
  (`doc/19` mục 5).
