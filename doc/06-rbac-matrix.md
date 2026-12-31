# VR-RIS PACS — Ma trận phân quyền RBAC

Tài liệu con của `README.md`, mục 6A: [//] Ma trận phân quyền RBAC (T48 trong sheet Công việc). Gom quyền đang nằm rải ở `README.md` Phần 5, `03-state-machine.md` mục 2.5, `04-his-ris-reconciliation.md`, `api/openapi.yaml` (`x-allowed-roles`) và `Frontend/src/shared/lib/auth.ts` về **một chỗ**, để backend (IN-14) viết theo và Frontend sửa cho khớp.

| Phiên bản | 0.1 (nháp — chưa được nhóm xác nhận) |
|---|---|
| Ngày | 2026-11-05 |
| Trạng thái tài liệu | Mọi điểm gắn [CHƯA CHỐT] là **đề xuất, chờ nhóm xác nhận**. Tài liệu này không đưa ra quyết định mới, chỉ gộp các đề xuất đã có |
| Nguồn ưu tiên khi các nguồn lệch nhau | `03-state-machine.md` mục 2.5 (chuyển trạng thái) > `openapi.yaml` (endpoint) > `04-…` (đối chiếu HIS/RIS) > `Frontend/src/shared/lib/auth.ts` (chỉ để đối chiếu, không phải nguồn quyết định) |
| Liên quan | IN-13, IN-14, IN-15; quyết định D15, D16, D22, D24, D34 (sheet Quyết định mở) |

Quy ước: mã vai trò là `ADMIN / CLINICIAN / TECHNICIAN / RADIOLOGIST / APPROVER` (bảng `role`, migration V2). Đây là vai trò **người dùng trong hệ thống**, không phải vai A–D của nhóm làm đồ án.

## 1. Nguyên tắc

1. **Chặn ở tầng API.** Frontend chỉ ẩn hoặc khóa nút; bỏ Frontend đi thì backend vẫn phải trả `403` đúng.
2. **`ADMIN` không đọc và không duyệt báo cáo, và (từ 2026-12-11) không nhập dữ liệu nghiệp vụ** (bệnh nhân, chỉ định, ca chụp, thông tin lâm sàng, ảnh, T2). `ADMIN` quản trị tài khoản/danh mục/audit và xử lý ngoại lệ (giải phóng khóa, mở lại ca, hủy ca T10, xử lý lệch định danh) [CHƯA CHỐT] D15. Ghi chú: ADMIN vẫn **xem** mọi dữ liệu (mọi `GET`).
3. **Người duyệt khác người đọc**, kể cả khi một người có cả hai vai trò [CHƯA CHỐT] D15.
4. **Mặc định từ chối.** Endpoint nào không có trong bảng 3 thì chỉ `ADMIN` gọi được cho tới khi nhóm bổ sung.
5. **Mọi lần bị từ chối vì sai vai trò hoặc sai người giữ ca đều ghi `audit_log`** (IN-15).

## 2. Tài khoản demo

Mật khẩu cả 5 tài khoản là `123456` (`database/README.md`). Chỉ dùng cho dev.

| Tài khoản | Vai trò | Khoa (`department_id`) |
|---|---|---|
| `admin` | `ADMIN` | 1 |
| `bslamsang` | `CLINICIAN` | 7 |
| `ktv` | `TECHNICIAN` | 1 |
| `bscdha` | `RADIOLOGIST` | 1 |
| `bsduyet` | `APPROVER` | 1 |

Mỗi tài khoản đang chỉ có một vai trò. Để thử quy tắc "người duyệt ≠ người đọc" và khóa mềm cần thêm một tài khoản `RADIOLOGIST` và một tài khoản `APPROVER` nữa (xem mục 7).

## 3. Endpoint × vai trò

Lấy từ `x-allowed-roles` trong `openapi.yaml` v0.1. Ô ghi "Có" = được gọi. Dấu `*` = còn điều kiện ở mục 4 hoặc 5.

| Endpoint | ADMIN | CLINICIAN | TECHNICIAN | RADIOLOGIST | APPROVER |
|---|---|---|---|---|---|
| `POST /auth/login` | công khai | công khai | công khai | công khai | công khai |
| `POST /auth/logout`, `GET /auth/me` | Có | Có | Có | Có | Có |
| `GET /viewer-access` (cổng xem ảnh gọi, không phải giao diện; xác thực bằng cookie `vrris_viewer`, `07` mục 6.5) | Có | Có | Có | Có | Có |
| `GET /patients`, `GET /patients/{id}` | Có | Có * | Có | Có | Có |
| `GET /patients/{id}/timeline` (lịch sử khám theo bệnh nhân, IN-27, 2026-12-12) | Có | Có (D34 áp cho phần lâm sàng: chỉ định của bác sĩ khác → `clinical = null`, `clinical_restricted = true`, **không** 403) | Có | Có | Có |
| `POST /patients` | — | Có | Có | — | — |
| `PATCH /patients/{id}` | — | Có * | Có * | — | — |
| `GET /imaging-orders`, `GET /imaging-orders/{id}` | Có | Có * | Có | Có | Có |
| `POST /imaging-orders`, `PATCH /imaging-orders/{id}` | — | Có | Có | — | — |
| `POST /imaging-orders/{id}/studies` | — | Có | Có | — | — |
| `GET /rooms`, `GET /rooms/{roomId}/beds` (danh mục buồng/giường, `doc/17`) | Có | Có | Có | Có | Có |
| `POST /beds/{bedId}/assignments`, `POST /beds/{bedId}/release` (`doc/17`) | Có | Có | — | — | — |
| `GET /imaging-orders/{id}/clinical-snapshot`, `…/versions`, `…/versions/{n}` | Có | Có * | Có | Có | Có |
| `PUT /imaging-orders/{id}/clinical-snapshot` (sửa lâm sàng, ghi phiên bản — V15) | — | Có * (D34: chỉ chỉ định của mình) | — | — | — |
| `GET /imaging-orders/{id}/clinical-snapshot/versions`, `GET .../versions/{versionNo}` (lịch sử phiên bản, V15) | Có | Có * | Có | Có | Có |
| `PUT /imaging-orders/{id}/clinical-snapshot` (sửa thông tin lâm sàng, ghi phiên bản mới, V15) | Có | Có * | — | — | — |
| `GET /studies`, `GET /studies/status-counts`, `GET /studies/{id}` | Có | Có * | Có | Có | Có |
| `GET /wards` (cây khoa lâm sàng Khoa → Buồng → Giường kèm số ca; chỉ số đếm, không có dữ liệu định danh — `doc/17` mục 8; cùng bộ lọc và cùng điều kiện với `GET /studies`) | Có | Có * | Có | Có | Có |
| `PATCH /studies/{id}` | — | Có * | Có | — | — |
| `POST /studies/{id}/transitions` | Có * | — | Có * | Có * | Có * |
| `GET /studies/{id}/status-history` | Có | Có * | Có | Có | Có |
| `GET /studies/{id}/reports`, `GET …/reports/current` | Có | Có * | Có | Có | Có |
| `PUT /studies/{id}/reports/current` | — | — | — | Có * | — |
| `GET /identity-conflicts`, `GET …/{id}` | Có | — | Có | — | — |
| `POST /identity-conflicts/{id}/resolution` | Có | — | Có | — | — |
| `GET /patients/{id}/print-documents`, `POST /patients/{id}/print-events` [CHƯA CHỐT] | Có | Có | Có | Có | Có |
| `GET /patients/export`, `GET /studies/export`, `POST /patients/export-events` [CHƯA CHỐT] | Có | Có * | Có | Có | Có |
| `GET /audit-logs` | Có | — | — | — | — |
| `GET/POST /admin/users`, `PATCH /admin/users/{id}`, `POST /admin/users/{id}/reset-password` (mục 3.1) | Có | — | — | — | — |
| `GET/POST/PATCH /admin/departments`, `/admin/devices`, `/admin/service-items`, `/admin/rooms`; `POST /admin/rooms/{roomId}/beds`, `PATCH /admin/beds/{id}` (mục 3.1) | Có | — | — | — | — |
| `GET /admin/neuroview/status` (tình trạng dịch vụ AI, không có dữ liệu bệnh nhân) | Có | — | — | — | — |
| `GET /departments`, `/devices`, `/service-items` | Có | Có | Có | Có | Có |
| `POST /integration/his/orders`, `POST /integration/pacs/study-notifications` | chỉ tài khoản hệ thống (`system`), không dùng JWT của người dùng | | | | |

`POST/PATCH /imaging-orders` mở cho CLINICIAN, TECHNICIAN (ADMIN bỏ từ 2026-12-11), nhưng **gửi kèm `room`/`bed`** (xếp giường) chỉ CLINICIAN — TECHNICIAN gửi thì 403 `FORBIDDEN`; tạo chỉ định không giường vẫn được (`doc/17` mục 4.1, 4.3).

### 3.1 Nhóm `/admin/*` (thêm 2026-12-11)

Cài đặt ở `AdminUserController`, `AdminCatalogController` (`@PreAuthorize(ADMIN_ROLE)`); **chưa có trong `openapi.yaml`** — cần bổ sung. Quy tắc riêng của quản lý tài khoản (`AdminUserServiceImpl`), mọi lần gọi đều ghi `audit_log` (`APP_USER`, kèm before/after):

| Quy tắc | Mã lỗi (HTTP) |
|---|---|
| Admin không tự khóa tài khoản hoặc tự gỡ vai trò `ADMIN` của mình | `ADMIN_SELF_LOCK_FORBIDDEN` (409) |
| **Admin không tự đổi vai trò của chính mình** (chặn tự thêm `RADIOLOGIST`/`APPROVER` để lách D15). Gửi lại đúng tập vai trò cũ thì vẫn được. Đổi vai trò người khác vẫn được | `ADMIN_SELF_ROLE_CHANGE_FORBIDDEN` (409) |
| Không khóa hoặc gỡ `ADMIN` của quản trị viên đang hoạt động cuối cùng | `LAST_ADMIN_PROTECTED` (409) |
| Mật khẩu khi tạo hoặc đặt lại: **tối thiểu 8 ký tự** (trước 2026-12-11 là 6), không yêu cầu độ phức tạp. Tài khoản seed `123456` không bị ảnh hưởng vì chỉ kiểm khi tạo/đặt lại | `VALIDATION_ERROR` (400) |

Ghi nhận: JWT chỉ đọc claim, không tra lại `is_active`; token hết hạn sau 15 phút (`app.security.jwt.expiration-minutes`), nên tài khoản vừa bị khóa còn dùng được token cũ tối đa 15 phút. Chấp nhận ở phạm vi đồ án, chưa xử lý.

`CLINICIAN` không gọi được `…/transitions` vì T1 (tạo ca) đi qua `POST /imaging-orders/{id}/studies`, không phải chuyển trạng thái.

## 4. Chuyển trạng thái (T1–T10)

**2026-12-11:** ADMIN không còn T1 và T2 (nhập liệu nghiệp vụ); vẫn giữ T4 (giải phóng khóa), T9 (mở lại), T10 (hủy ca).

Nguồn: `03-state-machine.md` mục 2.2 và 2.5. Backend kiểm theo thứ tự: đăng nhập → vai trò (`403`) → điều kiện nghiệp vụ (`422` hoặc `409`).

| Chuyển | ADMIN | CLINICIAN | TECHNICIAN | RADIOLOGIST | APPROVER | Điều kiện thêm |
|---|---|---|---|---|---|---|
| T1 Tạo ca → `SCHEDULED` | — | Có | Có | — | — | Có bệnh nhân, chỉ định, dịch vụ |
| T2 `SCHEDULED → UNREAD` | — | — | Có | — | — | Đã có `study_instance_uid` (ADMIN không làm T2 từ 2026-12-11) |
| T3 `UNREAD → READING` | — | — | — | Có | — | Ca chưa bị người khác khóa |
| T4 `READING → UNREAD` (bỏ dở) [CHƯA CHỐT] | Có (giải phóng khóa) | — | — | Có (người đang đọc) | — | Bắt buộc lý do |
| T5 `READING → READ` | — | — | — | Có (người đang đọc) | — | Kỹ thuật và kết luận không rỗng [CHƯA CHỐT] D14 |
| T6 `READ → APPROVING` | — | — | — | — | Có | Người duyệt ≠ người đọc [CHƯA CHỐT] |
| T7 `APPROVING → APPROVED` | — | — | — | — | Có (người đã mở duyệt) | Như T6 |
| T8 `APPROVING → READING` (trả lại) [CHƯA CHỐT] | — | — | — | — | Có | Bắt buộc lý do |
| T9 `APPROVED → READING` (mở lại) [CHƯA CHỐT] | Có | — | — | — | Có | Bắt buộc lý do, tạo version báo cáo mới |
| T10 `SCHEDULED → CANCELLED` [CHƯA CHỐT] | Có | — | Có | — | — | `study_instance_uid` còn NULL, bắt buộc lý do |

## 5. Giới hạn theo dữ liệu (row-level)

| Quy tắc | Áp dụng cho | Trạng thái | Ghi chú cài đặt |
|---|---|---|---|
| `CLINICIAN` chỉ thấy bệnh nhân/chỉ định/ca do mình chỉ định | Mọi `GET` ở mục 3 có dấu `*` cho `CLINICIAN` | **Đã làm cho `GET /imaging-orders/{id}/clinical-snapshot` (IN-11, 2026-11-12), cùng `PUT` và hai `GET .../versions` (2026-12-11)**; [CHƯA CHỐT] D34 **vẫn chưa dùng được** cho các endpoint `GET` còn lại | **Từ 2026-12-31 (`V18`) so theo tài khoản**: `ClinicianScopeSupport` (nơi duy nhất, dùng cho đọc/sửa lâm sàng và lịch sử khám) so `imaging_order.ordering_doctor_user_id` với id người gọi, khác hoặc `NULL` → `403`. Trước đó so họ tên nên hai bác sĩ trùng tên xem được ca của nhau. Cách gán tài khoản khi tạo/đổi bác sĩ: bác sĩ nhập đúng tên mình → tài khoản đang đăng nhập; người khác nhập hộ → chỉ khi đúng một bác sĩ đang hoạt động mang tên đó (phân biệt dấu, hoa thường), trùng tên thì để `NULL`. Bác sĩ chỉ đổi được ô "Bác sĩ chỉ định" trên chỉ định của mình; chỉ định của người khác hoặc chưa gắn tài khoản thì `403`, kỹ thuật viên đổi hộ. Mở rộng quy tắc này sang `GET /imaging-orders`, `GET /imaging-orders/{id}`, `GET /patients*`, `GET /studies*` là ngoài phạm vi IN-11 |
| Chỉ người đang giữ ca (`reading_user_id`) được lưu báo cáo và chốt đọc | T4, T5, `PUT …/reports/current` | [CHƯA CHỐT] (khóa mềm, D20) | Kiểm `reading_user_id = người gọi`, nếu không trả `403` |
| Chỉ người đã mở duyệt (`approving_user_id`) được duyệt hoặc trả lại | T7, T8 | [CHƯA CHỐT] | Như trên |
| Người duyệt ≠ người đọc | T6, T7 | [CHƯA CHỐT] D15 | So `approving_user_id` với `reading_user_id` của version báo cáo hiện hành; áp dụng cả khi người gọi có nhiều vai trò |
| Sửa trường định danh bệnh nhân (`patient_code`, họ tên, ngày sinh, giới, BHXH) | `PATCH /patients/{id}` | [CHƯA CHỐT] D24 | Chỉ `TECHNICIAN` (ADMIN bỏ từ 2026-12-11, vì ADMIN không còn `PATCH /patients`); `CLINICIAN` chỉ sửa các trường còn lại (SĐT, địa chỉ). Phải ghi `audit_log` với `before` và `after` |
| Chỉ `TECHNICIAN` được đặt `study_instance_uid` (ADMIN bỏ từ 2026-12-11) | `PATCH /studies/{id}` | Đã ghi trong `openapi.yaml` | Với `CLINICIAN`, trường này bị bỏ qua hoặc trả `403` (chọn một, ghi vào OpenAPI) |
| `ADMIN` được xem hết | Mọi `GET` | Theo đề xuất | |

## 6. Đối chiếu với Frontend (`auth.ts`)

Frontend mới chỉ ẩn nút. Cột "Đề xuất" là quyền mà backend sẽ áp dụng; Frontend cần sửa theo (gộp vào T30).

| Quyền trong Frontend | Frontend hiện tại | Đề xuất | Hành động |
|---|---|---|---|
| `patient.create` | ADMIN, CLINICIAN, TECHNICIAN | **CLINICIAN, TECHNICIAN** (bỏ ADMIN, 2026-12-11) | Đã làm ở `auth.ts`, backend `WRITE_ORDER_ROLES` |
| `patient.update` | ADMIN, CLINICIAN, TECHNICIAN | **CLINICIAN, TECHNICIAN** (bỏ ADMIN, 2026-12-11); trường định danh chỉ TECHNICIAN [CHƯA CHỐT] D24 | Đã làm; Frontend khóa riêng các trường định danh với `CLINICIAN` |
| `order.sync` | CLINICIAN, TECHNICIAN (bỏ ADMIN, 2026-12-11) | Chưa có endpoint tương ứng trong OpenAPI [CHƯA CHỐT] | Giữ nguyên cho tới khi có endpoint |
| `clinical.view` | Cả 5 | Giữ nguyên | — |
| `clinical.edit` | ADMIN, CLINICIAN (mới, 2026-12-11) | Giữ nguyên; CLINICIAN chỉ chỉ định của mình (D34) | Backend kiểm lại, UI chỉ ẩn nút |
| `report.write` | ADMIN, RADIOLOGIST | **Chỉ RADIOLOGIST** | **Bỏ ADMIN** |
| `report.approve` | ADMIN, APPROVER | **Chỉ APPROVER** | **Bỏ ADMIN** |
| `study.markReceived` | TECHNICIAN (bỏ ADMIN, 2026-12-11) | **TECHNICIAN** (tương ứng T2, đặt `study_instance_uid`, tải/nạp ảnh) | Đã làm |
| `study.reopen` | ADMIN | **ADMIN, APPROVER** [CHƯA CHỐT] D16 | **Thêm APPROVER** |
| `study.cancel` | (chưa có) | **ADMIN, TECHNICIAN** [CHƯA CHỐT] D07 | **Thêm mới** |
| `study.release` (giải phóng khóa) | (chưa có) | **ADMIN** [CHƯA CHỐT] D20 | **Thêm mới** |
| `conflict.resolve` | (chưa có) | **ADMIN, TECHNICIAN** [CHƯA CHỐT] D22 | **Thêm mới** (màn danh sách lệch dữ liệu, T34) |
| `audit.view` | (chưa có) | **ADMIN** | **Thêm mới** (T36) |
| `clinical.edit` (V15, 2026-12-11) | CLINICIAN | **CLINICIAN** (D34: chỉ chỉ định của mình); `PUT /imaging-orders/{id}/clinical-snapshot`; ADMIN **không** sửa | Đã làm ở `auth.ts`, `CLINICAL_WRITE_ROLES` |
| `patient.history` (IN-27, 2026-12-12) | CLINICIAN, TECHNICIAN, RADIOLOGIST, APPROVER, ADMIN (cả 5) | Cả 5; `GET /patients/{id}/timeline`; CLINICIAN chỉ mất phần lâm sàng của chỉ định không phải của mình (D34) | Backend `RestSupport.READ_ROLES`; `auth.ts` do Frontend thêm |
| `bed.assign` (mới, `doc/17`) | ADMIN, CLINICIAN | **ADMIN, CLINICIAN** — chọn/chuyển giường khi tạo/sửa chỉ định, `POST /beds/{id}/assignments` | Đã thêm ở `auth.ts` + `auth.test.ts` |
| `bed.release` (mới, `doc/17`) | ADMIN, CLINICIAN | **ADMIN, CLINICIAN** — `POST /beds/{id}/release` | Đã thêm ở `auth.ts`; chưa có nút (mục 3 của `06b`) |
| `list.print` | Cả 5 | **Cả 5** [CHƯA CHỐT] — đề xuất kèm IN-25 (`GET /patients/export`, `GET /studies/export`, `POST /patients/export-events`) | Bắt buộc ghi `audit_log` `EXPORT` (`patient_id` có nếu 1 bệnh nhân, `NULL` nếu nhiều — `09-…` mục 2.2) |
| `report.print` (mới) | Cả 5 | **Cả 5** [CHƯA CHỐT] — đề xuất kèm Task 5 | Bắt buộc ghi `audit_log` `PRINT` kèm `patient_id` mỗi lần in |
| `config.system` | ADMIN | ADMIN. Backend đã có nhóm `/admin/*` (mục 3.1); chưa vào OpenAPI [CHƯA CHỐT] | Giữ nguyên; bổ sung OpenAPI |

Frontend còn **không kiểm** điều kiện "người giữ ca" và "người duyệt ≠ người đọc". Đó là việc của backend, không sửa ở Frontend.

## 7. Dữ liệu seed cần bổ sung để kiểm thử

Thêm bằng migration mới (không sửa V7 vì đã nằm trên `main`; xem `database/README.md` mục quy tắc):

- Một tài khoản `RADIOLOGIST` thứ hai (ví dụ `bscdha2`), để thử khóa mềm giữa hai bác sĩ.
- Một tài khoản `APPROVER` thứ hai, hoặc một tài khoản có **cả** `RADIOLOGIST` và `APPROVER`, để thử "người duyệt ≠ người đọc".
- Một chỉ định có `ordering_doctor_user_id` là tài khoản `bslamsang`, nếu giữ giới hạn row-level cho `CLINICIAN` (D34).

Gộp chung với migration V8 nếu V8 được tạo (T16).

## 8. Test case RBAC (đề xuất cho IN-14)

| Mã | Tình huống | Gọi | Kết quả mong đợi |
|---|---|---|---|
| RBAC-01 | Chưa đăng nhập | `GET /studies` không có token | `401` |
| RBAC-02 | Token hết hạn hoặc sai chữ ký | `GET /auth/me` | `401` |
| RBAC-03 | `RADIOLOGIST` tạo bệnh nhân | `POST /patients` | `403` |
| RBAC-04 | `APPROVER` lưu báo cáo | `PUT …/reports/current` | `403` |
| RBAC-05 | `ADMIN` lưu báo cáo | `PUT …/reports/current` | `403` |
| RBAC-06 | `ADMIN` chuyển T7 (duyệt) | `POST …/transitions` | `403` |
| RBAC-07 | `CLINICIAN` xem audit log | `GET /audit-logs` | `403` |
| RBAC-08 | `ADMIN` xem audit log | `GET /audit-logs` | `200` |
| RBAC-09 | `RADIOLOGIST` thứ hai lưu báo cáo của ca người khác đang đọc | `PUT …/reports/current` | `403` |
| RBAC-10 | Người vừa đọc vừa có vai trò `APPROVER` duyệt ca mình đọc | T6 hoặc T7 | `403` (hoặc `422`, ghi rõ trong OpenAPI) |
| RBAC-11 | `RADIOLOGIST` xử lý identity-conflict | `POST …/resolution` | `403` (khớp RC-18 ở `04-…`) |
| RBAC-12 | `TECHNICIAN` hủy ca đã có `study_instance_uid` | T10 | `422` (đúng vai trò nhưng sai điều kiện) |
| RBAC-13 | `CLINICIAN` đặt `study_instance_uid` | `PATCH /studies/{id}` | Từ chối theo cách đã chọn ở mục 5 |
| RBAC-14 | Mỗi lần `403` ở trên | — | Có thêm dòng `audit_log` ghi người gọi, endpoint, lý do từ chối |
| RBAC-15 | Tải/xuất danh sách bệnh nhân hoặc ca chụp | `GET /patients/export`, `GET /studies/export` | Không có token → `401`; có vai trò hợp lệ → `200` (`text/csv`) + ghi `audit_log` `EXPORT` |

## 9. Điểm mở cần nhóm chốt trước khi viết RBAC

| ID | Câu hỏi | Đề xuất ở tài liệu này |
|---|---|---|
| D15 | `ADMIN` không đọc/duyệt; người duyệt ≠ người đọc kể cả `ADMIN` | Áp dụng |
| D16 | Ai được mở lại ca đã duyệt | `ADMIN`, `APPROVER`, bắt buộc lý do |
| D20 | Khóa mềm: thời hạn và ai giải phóng | Chưa chốt; tạm: `ADMIN` giải phóng được |
| D22 | Ai xử lý identity-conflict | `ADMIN`, `TECHNICIAN` |
| D24 | Ai được sửa tay trường định danh; cờ "đã sửa tay" lưu ở đâu | `TECHNICIAN`, `ADMIN`; nơi lưu chưa chọn |
| D34 | `CLINICIAN` chỉ thấy bệnh nhân mình chỉ định, dựa vào đâu | **Đã chọn** (IN-11; sửa 2026-12-31): lọc `ordering_doctor_user_id` = tài khoản người gọi (mục 5), áp dụng cho `GET /imaging-orders/{id}/clinical-snapshot`. Vẫn còn D10 (seed chưa khớp tên) và chưa mở rộng sang các `GET` khác — xem mục 5 |
| (mới) | Một người có nhiều vai trò: quyền là hợp của các vai trò, nhưng "người duyệt ≠ người đọc" vẫn áp dụng | Đề xuất áp dụng |
| (mới) | Có cần endpoint quản lý người dùng, máy, phân quyền (`config.system`) trong 8 tuần không | **Đã làm** (`/admin/*`, mục 3.1). Còn [CHƯA CHỐT] D15: có cấm hẳn gộp `ADMIN` với `RADIOLOGIST`/`APPROVER` hay không — hiện chỉ chặn admin tự đổi vai trò của mình |
