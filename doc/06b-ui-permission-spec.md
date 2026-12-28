# VR-RIS PACS — Đặc tả UI × permission theo component

Tài liệu con của `06-rbac-matrix.md` (không thay thế). Mục đích: dev Frontend tra cứu trực tiếp
component nào dùng permission nào, tab/trạng thái mặc định theo vai trò, trường bị khóa theo vai
trò — không phải đọc lại toàn bộ `06-rbac-matrix.md` mỗi lần code.

| Phiên bản | 0.1 (nháp — chưa được nhóm xác nhận) |
|---|---|
| Ngày | 2026-11-08 |
| Nguồn | `06-rbac-matrix.md` mục 6 (bảng đối chiếu `auth.ts`) · `03-state-machine.md` mục 2.5 · `13-user-stories.md` mục 5 (đối chiếu Frontend) · `Frontend/src/shared/lib/auth.ts`, `stateMachine.ts` sau khi đồng bộ T30 |
| Trạng thái tài liệu | Mọi điểm [CHƯA CHỐT] là đề xuất, chờ nhóm xác nhận — giống `06-rbac-matrix.md` |

## 1. Bảng quyền 5 vai trò (`auth.ts`, sau khi đồng bộ T30)

| Permission | ADMIN | CLINICIAN | TECHNICIAN | RADIOLOGIST | APPROVER |
|---|---|---|---|---|---|
| `patient.create` | — | Có | Có | — | — |
| `patient.update` | — | Có | Có | — | — |
| `order.sync` | — | Có | Có | — | — |
| `clinical.view` | Có | Có | Có | Có | Có |
| `clinical.edit` | — | Có | — | — | — |
| `patient.history` **(mới, IN-27)** | Có | Có | Có | Có | Có |
| `report.write` | — | — | — | Có | — |
| `report.approve` | — | — | — | — | Có |
| `study.markReceived` | — | — | Có | — | — |
| `study.reopen` | Có | — | — | — | Có |
| `study.cancel` **(mới)** | Có | — | Có | — | — |
| `study.release` **(mới)** | Có | — | — | — | — |
| `conflict.resolve` **(mới)** | Có | — | Có | — | — |
| `audit.view` **(mới)** | Có | — | — | — | — |
| `list.print` | Có | Có | Có | Có | Có |
| `report.print` | Có | Có | Có | Có | Có |
| `study.viewImage` | Có | Có | Có | Có | Có |
| `config.system` | Có | — | — | — | — |
| `bed.assign` **(mới, `doc/17`)** | Có | Có | — | — | — |
| `bed.release` **(mới, `doc/17`)** | Có | Có | — | — | — |

**2026-12-11:** gỡ `patient.create`, `patient.update`, `order.sync`, `clinical.edit`, `study.markReceived` khỏi `ADMIN` — admin chỉ quản trị và xử lý ngoại lệ, không nhập dữ liệu nghiệp vụ (khớp backend `RestSupport`, `TransitionPolicy` T2).

Đổi so với bản trước (T30): bỏ `report.write`/`report.approve` khỏi `ADMIN` (D15); thêm `APPROVER`
vào `study.reopen` (D16); thêm 4 permission mới `study.cancel`, `study.release`,
`conflict.resolve`, `audit.view` — chưa gắn vào bất kỳ nút nào (xem mục 3).

Thêm (2026-12-04): `bed.assign`, `bed.release` cho ADMIN và CLINICIAN (`17-quan-ly-buong-giuong.md` mục 4.3). `bed.assign` được **dùng thật** ở `AddStudyModal` và `UpdateStudyModal` (ô Buồng/Giường); `bed.release` chưa gắn nút nào (mục 3).

## 2. Component × permission × trạng thái code

| Component | File | Permission dùng | Tab/trạng thái mặc định theo vai trò | Trường khóa theo vai trò | Trạng thái |
|---|---|---|---|---|---|
| `WorklistPage` | `features/worklist/pages/WorklistPage.tsx` | `list.print` (nút "In danh sách" → xem trước → Xuất Excel/PDF); gọi `openGated` với `clinical.view`, `report.print` | **Có (T30, đổi 2026-12-26 sang 5 tab):** `RADIOLOGIST`, `TECHNICIAN`, `CLINICIAN` → tab "Chờ chụp / Chờ đọc"; `APPROVER` → tab "Đang duyệt"; tài khoản chỉ có `ADMIN` → tab "Tất cả". Ưu tiên theo thứ tự `RADIOLOGIST` → `APPROVER` → `TECHNICIAN`/`CLINICIAN` → `ADMIN`. Tab đặt ngay khi khởi tạo, không chờ `useStatusCounts`. Sau khi chuyển trạng thái, ca ra khỏi tab đang xem thì trang tự sang tab chứa trạng thái mới và giữ dòng đang chọn (riêng T10 hủy: bỏ chọn, ở nguyên tab); ở tab "Tất cả" không nhảy tab | — | Đã code |
| `StudyFilterBar` (thay `Sidebar` từ 2026-12-25) | `features/worklist/components/StudyFilterBar.tsx` | Không kiểm permission (chỉ là bộ lọc hiển thị theo `StudyFilters`, từ 2026-12-26 không còn checkbox trạng thái — trạng thái chỉ chọn qua 5 tab của `WorklistPage`) | — | — | Đã code |
| `TopBar` | `features/worklist/components/TopBar.tsx` | `patient.create` (nút "Thêm bệnh nhân"), `config.system` (icon mở popover cấu hình, chỉ `ADMIN` mở được), **`conflict.resolve`** (icon cảnh báo mở route `/conflicts`, 2026-12-08) | — | — | Đã code |
| `SystemConfigMenu` (trong `TopBar.tsx`) | `features/worklist/components/TopBar.tsx` | `list.print`, `report.approve` (nút "Duyệt toàn bộ danh sách" — H-05, [HOÃN], nút không có chức năng), `patient.create` | — | — | Giao diện có, nút chưa có chức năng (H-05) |
| `PatientPanel` | `features/worklist/components/PatientPanel.tsx` | `patient.update` ("Cập nhật"), `order.sync` ("Cập nhật từ HIS"), `patient.create` ("Thêm chỉ định"), `clinical.view` ("Lâm sàng"), `report.print` ("In"), `study.viewImage` ("Xem ảnh chụp"), **`study.markReceived`** ("Đánh dấu đã có ảnh", T2) và **`study.cancel`** ("Hủy ca", T10) — hai nút sau chỉ dựng khi ca đang `SCHEDULED`; ở trạng thái đó "Xem ảnh chụp" và "Báo cáo" bị ẩn cho đỡ chật | — | — | Đã code |
| `AddStudyModal` | `features/studies/components/AddStudyModal.tsx` | `bed.assign` (ô Buồng/Giường; mở hộp thoại qua nút đã gated `patient.create` ở `TopBar`/`PatientPanel`) | — | — | [OK] **Đã nối API 2026-11-12** — `POST /patients` (khi tick "Thêm mới bệnh nhân") rồi `POST /imaging-orders` kèm một ca chụp; xử lý 409 `PATIENT_DUPLICATE_CODE`/`PATIENT_SUSPECTED_DUPLICATE` và 400 `VALIDATION_ERROR` — **Buồng/Giường (2026-12-04):** dropdown Khoa → Buồng → Giường từ `GET /rooms`, `GET /rooms/{id}/beds`; khóa khi ngoại trú hoặc thiếu `bed.assign` (`doc/17` mục 5.1) |
| `UpdateStudyModal` | `features/studies/components/UpdateStudyModal.tsx` | `bed.assign` (ô Buồng/Giường; mở hộp thoại qua nút đã gated `patient.update` ở `PatientPanel`) | — | **Có (mới, T30):** `CLINICIAN` — khóa (disable, không ẩn) 5 trường định danh `Mã` (`patient_code`), `Họ tên` (`full_name`), `Ngày sinh` (`date_of_birth`), `Giới tính` (`gender`), `BHXH` (`social_insurance_no`), tooltip "Chỉ KTV hoặc Admin được sửa trường này". `TECHNICIAN`/`ADMIN` sửa được tất cả. `Địa chỉ`, `Chẩn đoán ban đầu`, `StudyInstanceUID` không bị khóa thêm (ngoài phạm vi D24) | [OK] **Đã nối API 2026-11-12** — trường bệnh nhân đi `PATCH /patients/{id}`, trường chỉ định đi `PATCH /imaging-orders/{id}`, trường ca chụp (máy chụp, `study_instance_uid`) đi `PATCH /studies/{id}`. Thêm **ô đổi máy chụp** (nguồn `GET /devices`) và **bảng so sánh chỉ gồm trường đã đổi** hiện trước khi bấm Lưu. `PATCH /studies/{id}` đã có trong `openapi.yaml` nhưng backend chưa cài (KAN-34) → ở chế độ `live` báo rõ phần nào chưa lưu được — **Buồng/Giường (2026-12-04):** như `AddStudyModal`; đổi buồng bắt buộc chọn lại giường |
| `UpdateFromHisModal` | `features/studies/components/UpdateFromHisModal.tsx` | Không tự kiểm (mở qua nút đã gated `order.sync` ở `PatientPanel`) | — | — | [LƯU Ý] **Tra cứu đã nối API 2026-11-12** (`GET /imaging-orders`, `GET /patients`), nhưng nút "Cập nhật" **vẫn khóa**: chưa có endpoint đồng bộ HIS nào trong `openapi.yaml`, Mock HIS theo HL7 v2 còn `H-03` [HOÃN]. Không phải màn "Danh sách lệch dữ liệu" (`conflict.resolve`) |
| `PatientTimelineModal` (IN-27) | `features/history/components/PatientTimelineModal.tsx` | **`patient.history`** (nút "Lịch sử khám" ở `PatientPanel`, mở qua `WorklistPage`); `study.viewImage` (nút "Xem ảnh" ở từng ca, chỉ khi ca không phải `SCHEDULED`/`CANCELLED`) | — | `CLINICIAN` xem chỉ định của bác sĩ khác: khối lâm sàng thay bằng thông báo "không có quyền xem" (backend trả `clinical_restricted = true`, D34), không phải lỗi | Đã code, nối `GET /patients/{id}/timeline` (live + mock) |
| `ClinicalModal` | `features/clinical/components/ClinicalModal.tsx` | `clinical.view` (mở qua `openGated` ở `WorklistPage`); **`clinical.edit`** (nút "Sửa", "Nhập thông tin lâm sàng", "Khôi phục phiên bản" — CLINICIAN chỉ chỉ định của mình do backend kiểm); `study.viewImage` (nút "Xem ảnh" tab 3, IN-23 cửa vào b) | — | — | Đã code (tab 1–3 nối dữ liệu thật; từ 2026-12-11 tab 1, 2, 4, 5 sửa được bằng `clinical.edit` kèm lịch sử phiên bản; tab 3 chỉ đọc) |
| `ReportModal` | `features/reports/components/ReportModal.tsx` | `report.write` (sửa nội dung báo cáo + nút "Lưu nháp"); mỗi nút chuyển trạng thái sinh từ `stateMachine.TRANSITIONS`, lọc theo `can(user, t.permission)`: T3/T4/T5 → `report.write`, T6/T7/T8 → `report.approve`, T9 → `study.reopen` | — | — | Đã code — **chưa kiểm** điều kiện bắt buộc (trường rỗng, khóa mềm, người duyệt ≠ người đọc); backend phải kiểm lại (`03-state-machine.md` mục 2.4) |
| `PrintModal` | `features/printing/components/PrintModal.tsx` | `report.print` (mở qua `openGated` ở `WorklistPage`) | — | — | Đã code |
| `ConflictsPage` | `features/conflicts/pages/ConflictsPage.tsx` | **`conflict.resolve`** — thiếu quyền thì **không gọi API**, chỉ hiện `EmptyState` nói cần vai trò nào (route `/conflicts` không chặn ở `RequireAuth` ngoài việc đòi đăng nhập) | — | — | [OK] **Đã nối API 2026-12-08** — `GET /identity-conflicts` (lọc theo `resolution`, `source`, `field_name`, phân trang, `sort=detected_at:asc|desc`) |
| `ConflictTable` | `features/conflicts/components/ConflictTable.tsx` | Không tự kiểm (nhận cờ `canResolve` từ trang) | — | — | Đã code — không hiện họ tên bệnh nhân ở bảng (dòng lệch chỉ mang `patient_id`; hồ sơ đọc trong hộp thoại) |
| `ResolveConflictDialog` | `features/conflicts/components/ResolveConflictDialog.tsx` | Không tự kiểm (nhận `canResolve`; thiếu quyền thì vẫn xem được, nút Xác nhận khóa) | — | — | [OK] **Đã nối API 2026-12-08** — `POST /identity-conflicts/{id}/resolution` + `GET /patients/{id}` để hiện hồ sơ. Khóa trước các lựa chọn backend sẽ từ chối (chưa gắn bệnh nhân, HIS không có giá trị, trường chưa áp tự động được) |
| `WorklistTable` | `features/worklist/components/WorklistTable.tsx` | `study.viewImage` (icon "Xem ảnh" ở hàng worklist, IN-23 cửa vào a) | — | — | Đã code |

## 3. Permission chưa gắn UI nào (liệt kê, không tự tạo giao diện)

Theo đúng yêu cầu khi đồng bộ (T30): các permission dưới đây đã thêm vào `auth.ts` theo đề xuất
ở `06-rbac-matrix.md` mục 6, nhưng **lúc đó không có component/nút/màn hình nào dùng tới** — không tự tạo giao diện mới ngoài phạm vi được giao.
Rà lại 2026-12-25: mọi dòng đều đã có giao diện, trừ phần ghi rõ bên dưới.

| Permission | Vai trò | Màn hình còn thiếu | Story liên quan (`13-user-stories.md`) |
|---|---|---|---|
| ~~`study.cancel`~~ | `ADMIN`, `TECHNICIAN` | [OK] **Đã làm 2026-11-12** — nút "Hủy ca" ở `PatientPanel` (chỉ hiện khi ca `SCHEDULED`), mở `StudyTransitionDialog` bắt nhập lý do. `CANCELLED` đã vào `StudyStatus` Frontend và `T10` đã vào `stateMachine.ts` (backend `enums.StudyStatus` đã có `CANCELLED`) | US-KTV-08 |
| ~~`study.release`~~ | `ADMIN` | [OK] **Đã làm** — nút giải phóng khóa (T4) ở `PatientPanel`, `ReportModal` và `/admin` mục Vận hành (`AdminOperationsSection`), bắt nhập lý do. `ADMIN` đi qua `study.release`, người đang đọc đi qua `report.write` | US-ADMIN-06 |
| ~~`conflict.resolve`~~ | `ADMIN`, `TECHNICIAN` | [OK] **Đã làm 2026-12-08** — route `/conflicts` (`features/conflicts`), bảng danh sách + hộp thoại ba lựa chọn `KEEP_RIS`/`TAKE_HIS`/`MANUAL_EDIT` gọi `GET /identity-conflicts`, `POST /identity-conflicts/{id}/resolution`. Lối vào: icon cảnh báo ở `TopBar`. `UpdateFromHisModal` vẫn **không phải** màn này | US-KTV-07, US-ADMIN-02, US-ADMIN-03 |
| ~~`bed.release`~~ | `ADMIN`, `CLINICIAN` | [OK] **Có nút ở `/admin` mục Danh mục** (`AdminCatalogsSection`), nên hiện chỉ `ADMIN` bấm được trên giao diện. `CLINICIAN` có quyền gọi API nhưng chưa có nút (`17-quan-ly-buong-giuong.md` mục 1) | — |
| `audit.view` | `ADMIN` | Màn xem `audit_log`: đã có trong cổng `/admin` (`AdminAuditSection`, `GET /audit-logs`); chưa có bộ lọc theo bệnh nhân/ca riêng. Cập nhật 2026-12-11 | US-ADMIN-04 |

**Cập nhật 2026-11-12.** `study.markReceived` trước đây cũng không có nút riêng — chỉ chạm tới được
qua `ReportModal` (vì `TRANSITIONS` có `T2` và modal sinh nút từ đó), tức là KTV phải mở màn "Báo cáo"
để nói rằng ảnh đã về, rất phản trực giác. Nay đã có nút **"Đánh dấu đã có ảnh"** ngay ở `PatientPanel`.

Điều kiện hiển thị của hai nút mới (Frontend chỉ ẩn/khóa, backend vẫn chốt):

| Nút | Hiện khi | Khóa kèm lý do khi |
|---|---|---|
| "Đánh dấu đã có ảnh" (T2) | ca `SCHEDULED` **và** có `study.markReceived` | chưa có `study_instance_uid` (SM-12) |
| "Hủy ca" (T10) | ca `SCHEDULED` **và** có `study.cancel` | đã có `study_instance_uid` (RBAC-12) |

Cả hai mở `features/studies/components/StudyTransitionDialog.tsx`; T10 là nhánh ngoại lệ nên **bắt
buộc nhập lý do** trước khi gửi (SM-11), lý do được ghi vào `study_status_history`.

## 4. Câu hỏi còn mở ([CHƯA CHỐT] chưa chốt, không tự quyết)

1. Mã lỗi/cơ chế từ chối khi `CLINICIAN` sửa trường định danh ở `UpdateStudyModal` — Frontend đã
   chọn **disable kèm tooltip** (giữ nguyên giá trị hiển thị, không ẩn), nhưng backend trả `403`
   hay chỉ bỏ qua trường khi `CLINICIAN` cố gọi thẳng API vẫn **chưa chốt** (`06-rbac-matrix.md`
   mục 5, `13-user-stories.md` mục 7 câu 2).
2. ~~Tab mặc định của `APPROVER` khi `useStatusCounts` chưa tải xong (lần đầu vào worklist, mạng
   chậm): giữ tab "Chờ" cho tới khi có số đếm rồi mới đổi sang `READ`/`APPROVING`, có thể gây giật
   tab~~ — **đã giải quyết 2026-12-26**: thanh trạng thái thu gọn còn 5 tab, `APPROVER` mở thẳng tab
   "Đang duyệt" (`READ` + `APPROVING`) ngay lúc khởi tạo, không còn phụ thuộc số đếm nên không giật tab
   (mục 2, dòng `WorklistPage`).
3. ~~`study.release` qua T4: tách permission riêng hay dùng chung `report.write`~~ — code hiện tách riêng:
   `ADMIN` dùng `study.release`, người đang đọc dùng `report.write`. Còn chờ nhóm xác nhận cách này.
