# 17. Quản lý buồng / giường (danh mục, quy tắc đặt tên, cờ còn chỗ)

> Trạng thái: **[NHÁP] v0.1** (2026-12-04). Nguồn duy nhất cho: quy tắc đặt mã buồng/giường, hai cờ `bed.is_occupied` / `room.is_full`, luật xếp/chuyển/trả giường. File khác **tham chiếu**, không chép lại (README mục 6.0).
>
> Nguồn gốc: trước đây `imaging_order.room` / `imaging_order.bed` là chuỗi tự do (seed ghi `P101`, `3`), bác sĩ tạo ca nội trú phải gõ tay, không có danh sách chọn, không biết giường nào còn trống. Tài liệu này đưa buồng/giường thành **danh mục** có kiểm soát.

---

## 1. Phạm vi

| Việc | Trạng thái |
|---|---|
| Danh mục khoa → buồng → giường (bảng `room`, `bed`) | Làm |
| Bác sĩ chọn Khoa → Buồng → Giường từ dropdown khi tạo/sửa chỉ định nội trú | Làm |
| Cờ `bed.is_occupied`, `room.is_full` tự bật/tắt khi xếp / chuyển / trả giường | Làm |
| Lịch sử nằm giường (`bed_assignment`) | Làm |
| Màn quản trị danh mục (thêm/sửa/ngừng dùng buồng, giường) | Làm — `/admin` mục Danh mục, chỉ ADMIN (`/admin/rooms`, `/admin/beds`) |
| Nút "Trả giường" trên giao diện | Làm cho ADMIN ở `/admin` mục Danh mục; CLINICIAN có quyền gọi API nhưng chưa có nút |
| Đồng bộ giường với HIS qua bản tin ADT (`ADT^A02` chuyển giường, `ADT^A03` xuất viện) | **[HOÃN]** — xem mục 6 |

RIS **không** là nguồn sự thật về giường của bệnh viện (đó là HIS). Bảng này chỉ phục vụ **chọn vị trí khi chỉ định chụp** và tránh hai bệnh nhân cùng một giường trong RIS.

---

## 2. Quy tắc đặt tên (quyết định của nhóm, 2026-12-04)

| Đối tượng | Quy tắc | Ví dụ |
|---|---|---|
| Mã buồng | `<số tầng><số buồng, đệm 0 đủ 2 chữ số>` | tầng 1 buồng 3 → `103`; tầng 1 buồng 10 → `110`; tầng 11 buồng 3 → `1103` |
| Mã giường | `<mã buồng>.<số giường>` (số giường không đệm 0) | giường 2 buồng 103 → `103.2`; giường 10 → `103.10` |

Biểu thức chính quy (dùng chung ở DB `CHECK`, backend `rule.RoomBedNamingRule`, frontend `shared/lib/roomBed.ts`):

- Buồng: `^[1-9][0-9]*(0[1-9]|[1-9][0-9])$` — phần cuối luôn là hai chữ số `01`–`99`, phần đầu là tầng.
- Giường: `^<mã buồng>[.][1-9][0-9]*$`.
- Ràng buộc chéo: `room.floor_no` = `mã buồng DIV 100`; `bed.code` = `room.code` + `.` + `bed.bed_no`.

Hệ quả: mã buồng **duy nhất toàn viện** (không trùng giữa các khoa), cho nên tầng đóng vai trò "dải mã" của khoa. Một khoa có thể trải nhiều tầng; một tầng không nên dùng chung cho hai khoa vì hai khoa sẽ tranh số buồng (ràng buộc UNIQUE sẽ chặn nếu trùng).

Giới hạn đã biết: tối đa 99 buồng mỗi tầng.

---

## 3. Mô hình dữ liệu

Chi tiết cột: `doc/02-erd.md` mục 4.13. Tóm tắt quan hệ: `department 1—n room 1—n bed 1—n bed_assignment n—1 patient`.

| Bảng | Vai trò |
|---|---|
| `room` | Buồng; thuộc **một khoa** (`department_id`), có `floor_no`, `is_active`, `is_full` |
| `bed` | Giường; thuộc một buồng, có `bed_no`, `is_active`, `is_occupied` |
| `bed_assignment` | Lịch sử: bệnh nhân nằm giường nào, từ lúc nào, đến lúc nào (`released_at IS NULL` = đang nằm) |

`imaging_order.room` / `imaging_order.bed` giữ nguyên là cột chuỗi (không thêm khóa ngoại) để không phá dữ liệu HIS gửi sang và migration cũ; tính đúng đắn do backend kiểm khi ghi (mục 4.1).

### 3.1. Hai cờ

| Cờ | Ý nghĩa | Ai ghi |
|---|---|---|
| `bed.is_occupied` (0/1) | Giường đang có bệnh nhân | Backend, **cùng transaction** với việc xếp/chuyển/trả giường. Không ai sửa tay |
| `room.is_full` (0/1) | **Mọi** giường đang dùng của buồng đều có người | Backend tính lại bằng `rule.RoomOccupancyRule.isFull(active, occupied)` sau mỗi thay đổi |

Quy ước: buồng **không có giường đang dùng** thì `is_full = 0` (không "đầy" vì không có chỗ để đầy; không hiện là hết chỗ nhưng cũng không có giường để chọn). Cờ chỉ là **bản lưu nhanh** cho danh sách chọn; nguồn sự thật là `bed_assignment` mở.

### 3.2. Một bệnh nhân một giường, một giường một bệnh nhân

Ở DB: hai cột sinh `open_bed_id`, `open_patient_id` (`STORED`, bằng `bed_id` / `patient_id` khi `released_at IS NULL`, ngược lại NULL), mỗi cột có `UNIQUE`. MySQL cho phép nhiều NULL trong `UNIQUE` nên chỉ **bản ghi đang mở** bị ràng buộc. Đây là lớp chặn cuối nếu hai yêu cầu đồng thời lọt qua kiểm tra ở service.

---

## 4. Nghiệp vụ

### 4.1. Khi tạo / sửa chỉ định (`POST /imaging-orders`, `PATCH /imaging-orders/{id}`)

Backend (`BedAssignmentService.placePatientForOrder`) kiểm theo thứ tự, lỗi đầu tiên được trả:

| Bước | Điều kiện sai | HTTP / mã lỗi |
|---|---|---|
| 1 | Người gọi không phải ADMIN/CLINICIAN mà có gửi buồng/giường | 403 `FORBIDDEN` |
| 2 | `patient_class` ≠ `INPATIENT` | 422 `ORDER_LOCATION_ONLY_INPATIENT` |
| 3 | Chỉ gửi một trong hai (buồng hoặc giường) | 422 `ORDER_LOCATION_INCOMPLETE` |
| 4 | Mã buồng sai quy tắc mục 2 | 422 `ROOM_CODE_INVALID` |
| 5 | Mã giường sai quy tắc mục 2 | 422 `BED_CODE_INVALID` |
| 6 | Giường không thuộc buồng (`103.2` với buồng `104`) | 422 `BED_NOT_IN_ROOM` |
| 7 | Buồng không có trong danh mục / đã ngừng dùng | 422 `ROOM_NOT_FOUND` |
| 8 | Buồng không thuộc khoa chỉ định | 422 `ROOM_NOT_IN_DEPARTMENT` |
| 9 | Giường không có trong danh mục | 422 `BED_NOT_FOUND` |
| 10 | Giường đã ngừng dùng | 422 `BED_INACTIVE` |
| 11 | Giường đang có **bệnh nhân khác** | 409 `BED_OCCUPIED` |
| 12 | Tranh chấp ghi đồng thời không giải quyết được | 409 `BED_ASSIGNMENT_CONFLICT` |

Khi hợp lệ: nếu bệnh nhân đang nằm giường khác thì **đóng** bản ghi cũ (`released_at = now`, giường cũ trống, cờ buồng cũ tính lại) rồi **mở** bản ghi mới (giường mới có người, cờ buồng mới tính lại) — tất cả trong một transaction. Xếp lại đúng giường đang nằm là không làm gì (idempotent).

Không gửi buồng/giường (cả hai trống) thì chỉ định vẫn tạo được — chưa biết giường không phải lỗi.

**Chuyển sang ngoại trú.** `PATCH` với `patient_class = OUTPATIENT` trên chỉ định đang có buồng/giường thì backend **trả giường** (đóng bản ghi nằm giường, `is_occupied = 0`, tính lại `is_full`) và **xóa** `room`/`bed` trên chỉ định, cùng transaction. Chi tiết:
- Chỉ trả khi bệnh nhân **đang nằm đúng giường ghi trên chỉ định này**; nếu giường đó thuộc chỉ định khác của cùng bệnh nhân (bệnh nhân chỉ có một giường) thì không động tới, tránh trả nhầm.
- Không đòi quyền `bed.assign`/`bed.release`: đây là hệ quả giữ dữ liệu nhất quán chứ không phải việc "chọn giường", và ai sửa được `patient_class` (kể cả KTV) cũng sẽ thấy giường được trả. Hành động vẫn ghi audit `BED_ASSIGNMENT`.
- Gửi kèm `room`/`bed` cùng lúc với `OUTPATIENT` vẫn bị 422 `ORDER_LOCATION_ONLY_INPATIENT`.
- Giao diện: chọn "Ngoại trú" ở hộp thoại sửa thì hai ô Buồng/Giường được xóa; chọn lại "Nội trú" trước khi lưu thì khôi phục vị trí cũ.

[LƯU Ý] `PATCH` bỏ qua trường `null` (hành vi chung của mapper) nên **không xóa được** buồng/giường bằng cách gửi `null` khi bệnh nhân vẫn nội trú; muốn bỏ vị trí mà vẫn nội trú dùng `POST /beds/{id}/release` (khi đó `room`/`bed` trên chỉ định **vẫn còn ghi giá trị cũ**, chưa được xóa — [CHƯA CHỐT] có nên tự xóa không).

### 4.2. Xếp / trả giường độc lập chỉ định

| Endpoint | Việc | Quyền |
|---|---|---|
| `POST /beds/{bedId}/assignments` (`patient_id`, `visit_code?`) | Xếp bệnh nhân vào giường (hoặc chuyển nếu đang nằm giường khác) | `bed.assign` |
| `POST /beds/{bedId}/release` | Trả giường (bệnh nhân ra viện / xuất khỏi giường) | `bed.release` |

Lỗi riêng: 404 `BED_NOT_FOUND`; 409 `BED_NOT_OCCUPIED` (trả giường đang trống); 422 `BED_ASSIGNMENT_PATIENT_NOT_FOUND`.

### 4.3. Quyền

`bed.assign` và `bed.release` thuộc **ADMIN** và **CLINICIAN** (bác sĩ lâm sàng — người chỉ định). KTV, BS CĐHA, BS duyệt **không** chọn/chuyển giường. Nguồn quyền: `doc/06-rbac-matrix.md` và `doc/06b-ui-permission-spec.md`. Backend luôn kiểm lại; UI chỉ khóa ô chọn.

### 4.4. Đồng thời (concurrency)

Hai bác sĩ cùng chọn một giường trống là tình huống thật. Thứ tự khóa cố định để không deadlock:

1. Khóa các hàng `room` liên quan theo **id tăng dần** (`SELECT … FOR UPDATE`; dùng `refresh(PESSIMISTIC_WRITE)` để không đọc nhầm ảnh chụp cũ của `REPEATABLE READ`).
2. Khóa giường, bản ghi nằm giường đang mở của giường và của bệnh nhân.
3. Đóng bản ghi cũ, `flush`, rồi mới chèn bản ghi mới (Hibernate mặc định chèn trước khi cập nhật, sẽ đụng `UNIQUE`).
4. Tính lại `is_occupied` / `is_full` từ dữ liệu vừa khóa.

Người đến sau nhận 409 `BED_OCCUPIED`; giao diện lấy lại danh sách và bỏ chọn giường.

Màn quản trị (`PATCH /admin/rooms/{id}`, `POST /admin/rooms/{roomId}/beds`, `PATCH /admin/beds/{id}`) theo cùng thứ tự khóa: buồng trước, giường sau. Nhờ vậy sửa danh mục cùng lúc có người xếp giường không ghi đè `is_occupied` / `is_full`; ngừng dùng giường hoặc buồng vừa có người nằm trả 409.

Khóa chỉ giữ trong lúc máy chủ đang ghi, không giữ khi người dùng đang mở form. Người đến sau chờ tối đa 5 giây (`innodb_lock_wait_timeout`, đặt ở `spring.datasource.hikari.connection-init-sql` trong `application.yml`); quá giờ hoặc bị MySQL hủy vì deadlock thì nhận 409 `RESOURCE_BUSY`, chưa có gì được ghi và chỉ cần thử lại.

### 4.5. Audit

`assign` ghi `CREATE`, `release` và việc xếp qua chỉ định ghi `UPDATE`, đều với `entity_type = BED_ASSIGNMENT`, đồng bộ qua `@Audited` (`doc/09`).

---

## 5. API đọc cho dropdown

| Endpoint | Tham số | Trả |
|---|---|---|
| `GET /rooms` | `department_id?`, `available_only?` | Buồng đang dùng, sắp theo tầng rồi mã; `available_only=true` loại buồng `is_full` |
| `GET /rooms/{roomId}/beds` | `available_only?` | Giường đang dùng của buồng, sắp theo số giường; `available_only=true` loại giường có người. 404 `ROOM_NOT_FOUND` |

Đặc tả đầy đủ: `doc/api/openapi.yaml`.

### 5.1. Giao diện

- **Hai hộp thoại** `AddStudyModal` (tạo chỉ định) và `UpdateStudyModal` (sửa) dùng ba ô phụ thuộc: **Khoa → Buồng → Giường**, tất cả là ô chọn (không gõ tay).
- Chỉ bật khi `patient_class = INPATIENT` **và** người dùng có `bed.assign`; ngược lại ô bị khóa kèm lý do (ngoại trú không có giường; không đủ quyền).
- Đổi khoa → xóa buồng, giường. Đổi buồng → xóa giường. Đổi sang ngoại trú → xóa cả hai.
- Danh sách buồng ẩn buồng `is_full` và danh sách giường ẩn giường có người, **trừ** giá trị bệnh nhân đang giữ (để hộp thoại sửa vẫn hiển thị đúng vị trí hiện tại). Giá trị cũ không còn trong danh mục hiện nhãn "(không có trong danh mục)".
- Mở hộp thoại nào cũng tải lại danh sách; gặp 409 thì tải lại ngay.
- Mock server trong trình duyệt mô phỏng đúng các luật và mã lỗi ở mục 4 (kiểm bằng `studiesApi.test.ts`).

---

## 6. Đồng bộ với HIS và ánh xạ khoa

Câu hỏi "HIS và RIS có phải đồng bộ giường không" — kết luận cho giai đoạn này:

1. **Chiều HIS → RIS** khi nhận `ORM^O01`: `PV1-3` (`point of care ^ phòng ^ giường`) được **tra theo danh mục** thay vì ghi chuỗi thẳng. Việc này do `HisLocationMappingService.resolve(pointOfCare, room, bed)` làm (đã cài và có test, 2026-12-04). **Chưa có đường gọi** vì `HisGateway` mới là bản giả lập (chưa tạo chỉ định từ HIS); khi làm H-03 chỉ cần gọi hàm này rồi `placePatientForOrder` nếu `hasLocation()`.
2. **Ánh xạ khoa (đã chốt cách làm, [NHÁP] chờ nhóm xác nhận):**

| Tình huống | Khoa chỉ định | Buồng/giường | Cảnh báo |
|---|---|---|---|
| Thành phần 1 trùng `department.code` (khoa đang dùng, `type = KHOA`, không phân biệt hoa thường) và buồng cùng khoa | khoa đó | giữ | — |
| Thành phần 1 để trống, buồng hợp lệ | **suy từ `room.department_id`** | giữ | — |
| Thành phần 1 không có trong danh mục (hoặc là `NHOM`, hoặc khoa đã tắt) | suy từ buồng nếu có, ngược lại `null` | giữ nếu có buồng hợp lệ | `POINT_OF_CARE_UNKNOWN` |
| Thành phần 1 và khoa của buồng **khác nhau** | khoa theo **thành phần 1** (HIS là nguồn chỉ định) | **bỏ** (không xếp giường ngoài khoa chỉ định) | `DEPARTMENT_ROOM_MISMATCH` |
| Không suy ra được khoa | `null` — người dùng chọn tay | bỏ | `DEPARTMENT_UNRESOLVED` |

3. **Buồng/giường:** phải đúng quy tắc mục 2, có trong danh mục đang dùng, giường thuộc buồng. Sai bước nào thì **bỏ cả buồng lẫn giường** (RIS chỉ nhận đủ cả hai, mục 4.1) kèm cảnh báo `ROOM_CODE_INVALID`, `ROOM_NOT_FOUND`, `BED_CODE_INVALID`, `BED_NOT_FOUND`, `BED_NOT_IN_ROOM`, `BED_WITHOUT_ROOM`, `ROOM_WITHOUT_BED`. **Không bao giờ tự tạo buồng/giường mới** từ dữ liệu HIS. Chỉ có buồng mà không có giường: khoa vẫn suy được từ buồng, nhưng không xếp giường.
4. **Cảnh báo không phải lỗi:** vị trí không ánh xạ được thì chỉ định vẫn tạo, bác sĩ RIS chọn lại bằng dropdown. Việc ghi cảnh báo vào log/`identity_conflict` do bước tích hợp quyết định (chưa làm). Giường đang có **bệnh nhân khác** không nằm trong ánh xạ (ánh xạ không biết bệnh nhân): người gọi nhận 409 `BED_OCCUPIED` từ `placePatientForOrder` và nên bỏ vị trí thay vì làm hỏng cả chỉ định.
5. **Dữ liệu giả của HIS đã đổi theo quy tắc mới:** `his-mock/his-orders.json` có thêm trường `pointOfCare`; hai ca nội trú là `NOI` / `202` / `202.1` (BN2608484, **trùng đúng** vị trí seed V12 của RIS) và `NGOAI` / `301` / `301.2` (BN2609124). `HisMockDataTest` giữ cho file này luôn đúng quy tắc, để mẫu demo không lặng lẽ rơi vào nhánh "không ánh xạ được". Các nhánh cảnh báo được kiểm bằng `HisLocationMappingServiceTest` với dữ liệu cố ý sai (ví dụ `A305`/`12` kiểu cũ).
6. **Chiều chuyển giường / xuất viện từ HIS** (`ADT^A02`, `ADT^A03`): **[HOÃN]** (H-08). Khi làm, gọi lại `BedAssignmentService.assign` / `release` (đã đủ idempotent), không phải sửa mô hình. Cho đến lúc đó ai chuyển giường ở HIS phải chuyển lại trên RIS (hoặc chấp nhận lệch vị trí). Sai lệch này **không ảnh hưởng ảnh/báo cáo** vì định danh theo `patient_code` và `accession_number`.
7. RIS không đẩy giường ngược về HIS (`ORU^R01` không mang vị trí).

---

## 7. Dữ liệu giả (V12)

| Khoa (`department.id`) | Tầng | Buồng | Giường mỗi buồng |
|---|---|---|---|
| Cấp cứu (6) | 1 | `101`, `102`, `103` | 4 (`101.1`…`101.4`) |
| Nội (7) | 2 | `201`, `202`, `203`, `204` | 4 |
| Ngoại (8) | 3 | `301`, `302`, `303` | 4 |

Hai chỉ định nội trú seed cũ (`id = 2`, `3`) đổi theo quy tắc mới: `P101`/`3` → `201`/`201.3`, `P102`/`1` → `202`/`202.1`, và có bản ghi `bed_assignment` mở tương ứng (hai giường đó `is_occupied = 1`).

Vì V1–V7 đã vào `main` (checksum Flyway), dữ liệu cũ **không sửa tại chỗ** mà đổi bằng `UPDATE` trong `V12__seed_room_bed.sql` (chỉ chạy khi mã cũ còn nguyên, nên không đè dữ liệu người dùng đã sửa).

---

## 8. Cây khoa lâm sàng trên worklist (2026-12-22)

> **2026-12-23 — Frontend đã gỡ** theo quyết định của nhóm: thanh bên trái worklist chỉ còn Khoa Chẩn đoán hình ảnh
> (Nhóm máy → Máy chụp); các khoa không có máy (Cấp cứu, Nội, Ngoại…) **không hiện** để không còn mục bấm vào mà
> không ra gì. **Backend giữ nguyên** (`GET /wards`, tham số `ordering_department_id` / `room` / `bed` của
> `GET /studies`) để dùng lại khi nhóm làm tiếp giao diện khoa lâm sàng. Phần dưới mô tả hợp đồng backend đó.

Backend dựng **Buồng → Giường** cho mỗi **khoa lâm sàng** từ danh mục ở mục 3.

- **Khoa lâm sàng** = khoa gốc loại `KHOA` đang dùng, không có máy chụp nào trong nhánh (backend tự xác định, không
  cấu hình cứng tên khoa).
- **`GET /wards`** trả cây kèm số buồng, số giường đang dùng, số giường đang có người, cờ hết chỗ, và **số ca chụp ở
  từng nút** theo cùng bộ lọc với bảng worklist (trạng thái của tab đang chọn, máy, thời gian, tìm kiếm). Chỉ số đếm, không có
  dữ liệu định danh bệnh nhân. Quyền: như `GET /studies` (`doc/06`).
- **Tích khoa / buồng / giường** thì `GET /studies` (và `status-counts`) nhận `ordering_department_id` / `room` / `bed`.
  Ba danh sách gộp **OR** thành một điều kiện vị trí, kết hợp **AND** với bộ lọc khác. Tích cấp trên bao trùm cấp dưới.
- **Một ca thuộc một nút** khi:

  | Nút | Theo phiếu chỉ định (vị trí **lúc** chỉ định) | **HOẶC** theo `bed_assignment` còn mở (vị trí **bây giờ**) |
  |---|---|---|
  | Khoa | khoa chỉ định = khoa | bệnh nhân đang nằm một buồng của khoa |
  | Buồng | `imaging_order.room` = mã buồng | bệnh nhân đang nằm một giường của buồng |
  | Giường | `imaging_order.bed` = mã giường | bệnh nhân đang nằm giường đó |

  Cần cả hai vế: phiếu ghi nơi nằm lúc chỉ định, còn bệnh nhân có thể đã chuyển giường sau đó (mục 4). Cùng một quy
  tắc cho bộ lọc (`StudyDaoImpl.locationPredicate`) và cho số đếm (`rule.WardTreeRule`), nên bấm vào nút nào bảng ra
  đúng số ca ghi cạnh nút đó (có test khóa điều này ở backend và ở mock Frontend).
- Trả giường (`POST /beds/{id}/release`) thì bệnh nhân không còn được tính là "đang nằm" ở đó; ca vẫn còn ở nút theo
  vị trí ghi trên phiếu.

## 9. Câu hỏi còn mở

| # | Câu hỏi | Gợi ý hiện tại |
|---|---|---|
| 1 | Một khoa có được nhiều tầng / hai khoa chung một tầng không? | Được nhiều tầng; tránh chung tầng (mục 2) |
| 2 | Có cần giường dự phòng / giường cách ly (trạng thái ngoài "có/không có người")? | Chưa; thêm cột trạng thái khi có yêu cầu |
| 3 | Trả giường bằng `POST /beds/{id}/release` có nên xóa `room`/`bed` trên chỉ định không? | Hiện chưa xóa (mục 4.1) — [CHƯA CHỐT] |
| 4 | Màn quản trị danh mục và nút "Trả giường" | [HOÃN] (H-08) |
| 5 | Cấp cứu (`E` ở `PV1-2`) có được chọn giường không? | Hiện `E`→`OUTPATIENT` nên không (doc/04) — [CHƯA CHỐT] |
