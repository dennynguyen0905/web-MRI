# Backend VR-RIS PACS

Spring Boot 3.3 (Java 21, Maven). **39 endpoint trên 13 controller**, có JWT + phân quyền bằng
`@PreAuthorize`, audit log ghi bằng AOP, DAO Hibernate tự viết (không dùng Spring Data JPA).

> Muốn hiểu toàn bộ backend — từng tầng, từng class, từng hàm, kèm 3 luồng end-to-end và bảng mã
> lỗi — đọc [`HUONG-DAN-DOC-CODE-BACKEND.md`](HUONG-DAN-DOC-CODE-BACKEND.md).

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

Mặc định đọc `src/main/resources/application.yml`: nối MySQL ở `localhost:3307/vr_ris`
(user `ris` / `ris_dev_pw`, khớp `database/README.md`), serve ở `http://localhost:8081/api/v1`.

Swagger UI: `http://localhost:8081/api/v1/swagger-ui.html`.

### Build và test

```bash
mvn verify      # cần bật Docker Desktop: test tầng DAO dùng Testcontainers (MySQL 8)
```

Hiện **504/504 test xanh**. Trong đó có 9 luật ArchUnit (`LayeredArchitectureTest`) kiểm hướng phụ
thuộc giữa các tầng — **ArchUnit đỏ là build đỏ**.

### Biến môi trường

| Biến | Mặc định | Dùng để |
|---|---|---|
| `APP_SECURITY_JWT_SECRET` | khóa dev trong `application.yml` | Khóa ký JWT, dài từ 32 byte. **Ngoài môi trường dev phải truyền từ Kubernetes Secret**, không để lại trong file commit vào git |
| `APP_OHIF_BASE_URL` | `http://localhost:8043` | Base URL của OHIF Viewer, dùng dựng deep-link xem ảnh |

Frontend lúc dev chạy ở cổng 5173 và gọi trực tiếp backend, nên CORS mở sẵn cho origin đó
(`app.cors.allowed-origins`).

## Nhóm endpoint đã làm

| Nhóm | Đường dẫn gốc | Nội dung |
|---|---|---|
| `auth` | `/auth` | Đăng nhập, đăng xuất, người dùng hiện tại |
| `reference-data` | `/departments`, `/devices`, `/service-items`, `/rooms` | Cây khoa, máy chụp, danh mục dịch vụ, buồng và giường |
| `patients` | `/patients` | Tìm, xem, tạo, sửa bệnh nhân; xuất CSV; ghi nhận lần xuất/in |
| `imaging-orders` | `/imaging-orders` | Chỉ định chụp, dữ liệu lâm sàng, thêm ca chụp vào chỉ định |
| `studies` | `/studies` | Worklist, đếm theo trạng thái, chi tiết ca, sửa ca, chuyển trạng thái, lịch sử, link xem ảnh, xuất CSV |
| `reports` | `/studies/{studyId}/reports` | Các phiên bản báo cáo, báo cáo hiện hành, lưu nháp |
| `beds` | `/beds` | Xếp, chuyển, trả giường |
| `identity-conflicts` | `/identity-conflicts` | Lệch dữ liệu giữa HIS và RIS: danh sách, chi tiết, xử lý |
| `printing` | `/patients/{patientId}` | Tải phiếu kết quả dạng PDF, ghi nhận lần in |
| `audit-logs` | `/audit-logs` | Nhật ký truy vết hệ thống |

Response JSON dùng `snake_case` đúng tên cột trong `doc/02-erd.md`, và chỉ trả đúng field có trong
contract — entity có thêm vài cột nội bộ (`is_active`, `station_name`…) nên không trả ra ngoài.
Danh mục chỉ trả hàng có `is_active = true`.

## Chưa làm

- **Phân quyền đầy đủ.** `@PreAuthorize` hiện kiểm theo claim `roles` thô trong JWT; chưa có màn
  quản lý người dùng và chưa khớp hết `doc/06-rbac-matrix.md`.
- **Audit khi bị chặn ở controller.** `@PreAuthorize` chạy trước khi vào tầng service nên không đi
  qua `AuditLogAspect`; trường hợp 403 ở controller hiện chưa ghi được `audit_log`. Nợ kỹ thuật
  đã biết, xem javadoc của `AuditLogAspect`.
- **Pipeline tự phát hiện lệch dữ liệu** lúc đồng bộ chỉ định từ HIS; hiện chỉ đọc và xử lý những
  dòng `identity_conflict` đã có.
- **Cổng HIS thật.** Chỉ có bản giả lập đọc từ file JSON tĩnh (`JsonFileHisGateway`); bản HL7 v2
  qua MLLP nằm ngoài phạm vi.
- **Flyway.** Migration chạy ở `database/docker-compose.yml` (xem `database/README.md`); backend đặt
  `spring.flyway.enabled=false` và `ddl-auto=none` để không tạo hay sửa schema trùng.
