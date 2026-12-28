# VR-RIS PACS — Frontend

Giao diện RIS. Stack: **React 19 · TypeScript · Vite 7 · Tailwind CSS 4**, không dùng thư viện UI ngoài —
mọi control (nút, input, select, modal, popover, tag, icon) đều tự viết trong `src/shared/ui`.

## Chạy

```bash
npm install
npm run dev     # http://localhost:5173
npm run build   # ra dist/, dùng cho image nginx ở deploy/docker/frontend.Dockerfile
```

Yêu cầu Node.js 20+. CI chạy **Node 22** — trước khi push nên chạy test bằng đúng bản này: đã có test chỉ đỏ trên
Node 22 mà xanh trên Node 24 (`shared/api/http.test.ts`, 2026-12-25).

### Biến môi trường

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `VITE_API_MODE` | `live` | `live` gọi backend thật; `mock` chạy mock server trong trình duyệt. Vitest luôn dùng `mock` |
| `VITE_API_BASE_URL` | `/api/v1` | Đường dẫn tương đối **cùng origin** (`doc/14` mục 3.2) — nginx của `ris-frontend` proxy `/api/` sang backend nên không cần CORS |
| `VITE_DEV_API_TARGET` | `http://localhost:8081` | Khi `npm run dev`, proxy của Vite thay vai trò nginx |
| `VITE_PERSIST_SESSION` | `true` | Access token giữ trong `sessionStorage`, sống qua lần tải lại trang — **nợ kỹ thuật** (`doc/09` mục 1.2). Đặt `false` để chỉ giữ trong bộ nhớ |
| `VITE_OHIF_BASE_URL` | `http://127.0.0.1:8899` | Origin của OHIF: kiểm nguồn thông điệp nháp AI gửi về `ReportModal`, link NeuroView, và viewer-link ở chế độ mock. Ở `live`, link nút "Xem ảnh" do backend trả về |

Chạy giao diện khi không có backend:

```bash
VITE_API_MODE=mock npm run dev
```

## Đăng nhập

Cả hai chế độ dùng 7 tài khoản seed của `database/migrations/V7` + `V8`, mật khẩu chung `123456`
(riêng máy phục vụ `mri.dtree.dev` đã đổi mật khẩu, `doc/19` mục 13.4):
`admin`, `bslamsang`, `ktv`, `bscdha`, `bscdha2`, `bsduyet`, `bsduyet2`.

Ở trang đăng nhập, bấm một tài khoản demo: chế độ `mock` điền sẵn cả tên lẫn mật khẩu; chế độ `live` chỉ điền
tên (và không hiện mật khẩu chung), vì backend thật có thể đã đổi mật khẩu.

Ba route cần đăng nhập:

| Route | Nội dung |
|---|---|
| `/worklist` | Worklist — trang mặc định của mọi vai trò trừ ADMIN |
| `/conflicts` | **Danh sách lệch dữ liệu HIS ↔ RIS**, vào bằng icon cảnh báo trên thanh công cụ. Chỉ `ADMIN` và `TECHNICIAN` (`conflict.resolve`) thấy dữ liệu; vai trò khác vào URL chỉ nhận thông báo thiếu quyền |
| `/admin` | Cổng quản trị, chỉ `ADMIN`, là trang mặc định sau khi ADMIN đăng nhập: tổng quan, tài khoản, danh mục và buồng/giường, vận hành ca (giải phóng khóa), lệch dữ liệu, audit log, cấu hình |

Chưa đăng nhập mà vào `/worklist` thì bị chuyển về `/login` và quay lại đúng chỗ sau khi đăng nhập.
Access token giữ trong **`sessionStorage`**: tải lại trang vẫn còn phiên, đóng tab là mất. Đề xuất ở `doc/09` mục 1.2 là
chỉ giữ trong bộ nhớ + refresh token trong cookie `HttpOnly`, chưa làm được vì backend chưa có refresh token — đây là nợ
kỹ thuật đang mở.

Xử lý lỗi theo `doc/06` mục 8: **401** → dọn phiên, về trang login; **403** → hiện dải cảnh báo
"không đủ quyền", **không** đăng xuất.

## Cấu trúc

Theo `doc/15-kien-truc-backend.md` mục 7: component **không** gọi thẳng `fetch`, chỉ đi qua hook →
tầng `api` của feature → `shared/api`.

```
src/
  app/App.tsx                  router + AuthProvider + RequireAuth
  shared/
    ui/                        Icon, controls (Button/Input/Select/Modal/Popover/Tag/Textarea), StatusChip
    lib/                       types (mã ERD), status, stateMachine, auth (RBAC), format,
                               fileBytes (đọc byte từ File), dicom (đọc header DICOM),
                               dicomWrite (ghi file DICOM), nifti (đọc NIfTI-1),
                               niftiToDicom (chuyển NIfTI → DICOM), dicomFiles (luật nhận file)
    api/
      http.ts                  HttpClient trên fetch + ApiError (401/403); tải file lên dùng XHR
                               (`requestUpload`) để có tiến độ gửi
      dto.ts                   DTO snake_case đúng openapi.yaml
      mappers.ts               DTO → kiểu miền camelCase
      session.ts               nơi giữ access token
      client.ts                chọn mock hay live
      mock/{seed,mockClient}   mock server trong trình duyệt, chép đúng seed V7+V8
    hooks/useAsync.ts          hook gọi API dùng chung
  features/
    auth/                      api, useAuth, RequireAuth, LoginPage
    admin/                     api, AdminPage và 7 mục: Dashboard, Users, Catalogs, Operations, Conflicts, Audit, Settings
    worklist/                  api, hooks, TopBar/StudyFilterBar/WorklistTable/PatientPanel/RelatedOrders/Pagination, WorklistPage
    clinical/                  api + ClinicalModal (5 tab)
    history/                   api, hook, lib (sắp xếp/gom tháng), EncounterCard, PatientTimelineModal — "Lịch sử khám" (IN-27)
    conflicts/                 api, hook, lib (nhãn trường + mã lỗi), ConflictTable,
                               ResolveConflictDialog, ConflictsPage — màn "Danh sách lệch dữ liệu"
    reports/                   api, useStudyReport, ReportModal
    studies/                   AddStudyModal, UpdateStudyModal, UpdateFromHisModal,
                               UploadImagesModal (tải ảnh DICOM lên PACS)
    printing/                  api, lib (dựng phiếu, chia trang, luồng in), PrintModal, font đóng gói
```

## Những chỗ bám tài liệu

- **Mã trạng thái** dùng mã DB/API, đủ 7 giá trị `SCHEDULED/UNREAD/READING/READ/APPROVING/APPROVED/CANCELLED`,
  khớp `enums.StudyStatus` của backend; nhãn tiếng Việt nằm trong `shared/lib/status.ts`.
- **Tuổi** lấy `age` + `age_approximate` từ API: `~68` khi ngày sinh chỉ có năm/tháng, `—` khi
  không có ngày sinh. Không bao giờ ra `0` (`01-scope.md` mục 6 bước 10, TC-09).
- **Chuyển trạng thái** sinh từ `shared/lib/stateMachine.ts` (T2–T10 theo `doc/03`), lọc tiếp theo
  vai trò. Backend vẫn kiểm lại — 403/409 hiện ngay trong modal báo cáo.
- **Kỹ thuật và kết luận** lấy từ báo cáo hiện hành, không lấy từ `study` (`doc/02-erd.md` mục 10).
- **Lọc theo thời gian**: chỉ hai ô chọn ngày, đúng tham số `date_from`/`date_to` của `GET /studies`.
  Năm nút khoảng thời gian nhanh đã bỏ theo yêu cầu của nhóm.
- **Bộ lọc worklist**: không còn panel trái. Hàng `StudyFilterBar` ngay trên bảng gồm loại máy (X-quang gộp `CR` + `DX`, CT, MRI, Siêu âm) → tên máy thuộc loại đó, rồi loại bệnh nhân, chỉ định, bộ phận chụp. Tên khoa có máy chụp hiện chính giữa hàng trên cùng (`TopBar`). Mọi ô đều do backend lọc trên cả danh sách (`modality`, `device_id`, `patient_class`, `service_item_id`, `body_part` của `GET /studies`), nên số ca, phân trang và "In danh sách" luôn khớp với bộ lọc.
- **Thanh trạng thái 5 tab** (từ 2026-12-26, thay tab "Chờ"/"Đã thực hiện" + checkbox trạng thái): **Tất cả** · **Chờ chụp / Chờ đọc** (`SCHEDULED`, `UNREAD`, `READING`) · **Đang duyệt** (`READ`, `APPROVING`) · **Duyệt xong** (`APPROVED`) · **Đã hủy** (`CANCELLED`, chữ nhỏ xám, tách bằng vạch ngăn để khó bấm nhầm). Định nghĩa một nguồn: `WORKLIST_TABS` trong `shared/lib/status.ts`. Tab gửi danh sách `status` lên `GET /studies` (tab "Tất cả" không gửi `status`), **không gửi `tab`** nữa; backend giữ nguyên, vẫn nhận `tab=PENDING|DONE`. Số trên tab là tổng `byStatus` của `GET /studies/status-counts`. Tab mặc định theo vai trò: `doc/06b` mục 2. Phím ←/→/Home/End chuyển tab. Tab "Chờ chụp / Chờ đọc" có thêm cột Trạng thái cạnh bộ cột của KTV (Mã BN, Ngày sinh, Tuổi…); các tab khác dùng bộ cột "Thông tin bệnh nhân". Chuyển trạng thái làm ca ra khỏi tab đang xem thì trang tự sang tab chứa trạng thái mới và giữ dòng đang chọn (T10 hủy: bỏ chọn, ở nguyên tab).
- **Màn hình nhỏ**: panel bệnh nhân thành ngăn kéo, bảng worklist thành thẻ; dưới 1024px (`lg`) hàng lọc ẩn, mở bằng nút "Bộ lọc".
- **Bộ lọc đã [HOÃN]** (đồng bộ HIS, BHYT, ca quá hạn) không dựng, vì backend không có tham số
  tương ứng — dựng ra sẽ là nút bấm không làm gì.

## In phiếu kết quả

Nút **In** ở panel bệnh nhân mở hộp thoại chọn nội dung. Mỗi mục được chọn in ra **một tờ riêng**.

- **In / Lưu PDF**: lấy lại dữ liệu mới nhất từ máy chủ, dựng phiếu trong iframe ẩn, gọi
  `POST /patients/{id}/print-events` (ghi `audit_log` action `PRINT`), **thành công rồi mới** mở hộp thoại in của trình
  duyệt (in giấy hoặc Save as PDF). Chạy được cả ở chế độ mock.
- **Tải PDF từ máy chủ**: gọi `GET /patients/{id}/print-documents` cho từng mục, backend dựng PDF.
  Chỉ bật ở chế độ `live`.

**Kết quả chẩn đoán hình ảnh** chỉ in được khi báo cáo hiện hành đã `APPROVED`: hộp thoại khóa lựa chọn này, máy chủ trả
422 `PRINT_REPORT_NOT_APPROVED`. Chọn "Chọn tất cả" lúc chưa duyệt thì in bốn phần còn lại và báo rõ tờ bị bỏ lại.

Hai đường in phải ra **cùng một phiếu** (mẫu: `doc/mau-in/`). `features/printing/lib` là bản chép đôi của Backend, sửa một
bên thì sửa cả bên kia:

| Việc | Frontend (`lib/`) | Backend |
|---|---|---|
| Nội dung từng tờ | `sheet.ts`, `overview.ts` | `PrintSheetFactory`, `PrintOverviewFields` |
| Ngắt dòng, chia trang | `text.ts`, `paginate.ts` | `PrintText`, `PrintPagination` |
| Kích thước, cỡ chữ | `metrics.ts` | `PrintMetrics`, `PdfPrintRenderer` |
| Vẽ | `sheetHtml.ts`, `code128.ts` | `PdfPrintRenderer`, `PdfSheetBody`, `PdfPageCanvas` |

`doc/mau-in/doi-chieu-hai-duong-in.json` là bộ ca đối chiếu chung: `parity.test.ts` và `PrintParityTest` cùng đọc, lệch một
bên là test đỏ. Font (Open Sans, OFL) nằm ở `assets/fonts/` và phải là cùng file với `Backend/src/main/resources/fonts/print/`.

Dữ liệu: chỉ **Kết quả chẩn đoán hình ảnh** là dữ liệu thật của RIS; tổng quan khám và
xét nghiệm, đơn thuốc và phẫu thuật thủ thuật nằm trong `clinical_snapshot` (dữ liệu giả lúc đầu) và
**sửa được** từ 2026-12-11 với quyền `clinical.edit` (chỉ CLINICIAN, chỉ chỉ định của mình; ADMIN không sửa): mỗi lần lưu ghi
một phiên bản mới, nút "Lịch sử phiên bản" xem lại và khôi phục. Hộp thoại ghi rõ từng mục lấy dữ liệu từ đâu.

[LƯU Ý] In ấn phiếu lẻ vẫn là chức năng phụ `H-05` [HOÃN] ở `01-scope.md` mục 4. Muốn đưa hẳn vào IN thì phải
ghi bảng thay đổi phạm vi (mục 9) và chốt quyền `report.print` ở `doc/06` mục 3.

## In danh sách (`IN-25` [CHƯA CHỐT])

Chỉ còn **một** nút **"In danh sách"** trên thanh công cụ worklist (cùng **"In toàn bộ danh sách"** trong menu Cấu hình hệ thống). Nút "Tải danh sách" cũ (file Word) đã gộp vào đây.

- Bấm nút chỉ **mở cửa sổ xem trước** (`ListPreviewModal`) với mọi ca khớp bộ lọc hiện tại (không chỉ trang đang xem; "In toàn bộ" thì mọi trạng thái, bỏ qua bộ lọc). Bản xem trước là đúng HTML sẽ in, đặt trong iframe `sandbox=""`. Chưa in, chưa tải file và **chưa ghi audit**.
- Ngay trên bảng (bản xem trước, bản in và Excel): bên trái là tổng số bệnh nhân (đếm bệnh nhân khác nhau), bên phải là dòng nghiêng "Thời gian chụp từ … đến …" có giờ phút. Hai ô ngày của worklist luôn lọc theo giờ lên lịch chụp (`time_field=SCHEDULED`); giao diện không còn ô chọn loại thời gian, API vẫn giữ tham số.
- Góc trên bên phải cửa sổ có hai lựa chọn:
  - **Xuất Excel**: file `.xlsx` dựng ngay trong trình duyệt (`lib/listXlsx.ts`, cùng cột với bản in), mọi ô là chuỗi nên mã bệnh nhân và công thức không bị Excel diễn giải. Ghi `audit_log` `action = 'EXPORT'`.
  - **Xuất PDF**: mở hộp thoại in của trình duyệt, chọn "Lưu thành PDF" để ra file PDF (hoặc chọn máy in). Ghi `audit_log` `action = 'PRINT'`.
- Audit ghi qua `POST /patients/export-events` (kèm `patient_id` nếu cả danh sách chỉ thuộc 1 bệnh nhân, `NULL` nếu nhiều bệnh nhân, theo `doc/09` mục 2.2), mỗi lần chọn Excel hoặc PDF một lần; ghi audit lỗi thì không tải/không in.
- Hoạt động ở cả hai chế độ `mock` và `live`, chỉ dùng dữ liệu giả (`R-03`), cột Tuổi tuân thủ `AgeCalculator` (`~68` khi ngày sinh chỉ biết năm/tháng, `—` khi không có ngày sinh, không bao giờ là `0`).

## Lịch sử khám theo bệnh nhân (`IN-27` [CHƯA CHỐT])

Nút **"Lịch sử khám"** ở panel bệnh nhân (`PatientPanel`, quyền `patient.history` — cả 5 vai trò) mở `PatientTimelineModal`:
timeline dọc theo tháng, mỗi lần khám (= một chỉ định) là một thẻ gồm khoa, bác sĩ chỉ định, chẩn đoán lâm sàng, buồng/giường,
các ca chụp kèm kết luận báo cáo (bấm "Xem chi tiết báo cáo" để đọc kỹ thuật/mô tả/chẩn đoán/khuyến nghị) và khối thông tin lâm sàng
(thu gọn mặc định). Lần khám của ca đang chọn ở worklist được đánh dấu "ĐANG XEM". Chỉ đọc.

- Gọi `GET /patients/{id}/timeline` (`doc/api/openapi.yaml`, operationId `getPatientTimeline`) qua `features/history/api/historyApi.ts`.
- **D34 không phải lỗi:** CLINICIAN xem chỉ định của bác sĩ khác thì backend trả `clinical = null` + `clinical_restricted = true`,
  thẻ hiện "Chỉ định của bác sĩ khác — không có quyền xem thông tin lâm sàng".
- Timeline không trả `study_instance_uid` mà trả cờ `has_image` (backend hỏi PACS); nút "Xem ảnh" theo cờ này. PACS không trả lời
  thì cờ rỗng, lúc đó suy theo trạng thái ca. Backend vẫn là nơi chốt khi gọi `viewer-link`.
- Mock: seed có thêm 4 chỉ định cũ (id 34-37) cho BN 1, 4, 15 — **chỉ có ở mock**. Dùng `bslamsang` xem BN 4 để thấy cả lần khám của mình
  lẫn lần của bác sĩ khác. Nếu trình duyệt đã lưu mock DB cũ (`localStorage` khóa `vr-ris.mock-db.v1`) thì xóa khóa đó để thấy dữ liệu mới.
- Test: `features/history/**` (hàm thuần, mapper + mock D34, thẻ lần khám, modal trong jsdom).

## Thao tác ghi dữ liệu

| Màn | Gọi endpoint | Ghi chú |
|---|---|---|
| **Thêm ca chụp** (`AddStudyModal`) | `POST /patients` → `POST /imaging-orders` | Backend bắt buộc `studies` không rỗng, nên một lần tạo luôn sinh **một chỉ định + một ca chụp**. Bỏ tick "Thêm mới bệnh nhân" để tìm bệnh nhân có sẵn qua `GET /patients` |
| **Cập nhật ca chụp** (`UpdateStudyModal`) | `PATCH /patients/{id}`, `PATCH /imaging-orders/{id}`, `PATCH /studies/{id}` | Có ô đổi máy chụp và bảng so sánh chỉ gồm trường đã đổi |
| **Đánh dấu đã có ảnh** (T2) · **Hủy ca** (T10) | `POST /studies/{id}/transitions` | Nút ở `PatientPanel`, chỉ hiện khi ca `SCHEDULED` |
| **Tải ảnh lên PACS** (`UploadImagesModal`) | `POST /studies/{id}/images` (multipart) | Nút **"Tải ảnh lên"** ở `PatientPanel` — xem mục "Tải ảnh MRI lên PACS" dưới đây |
| **Cập nhật từ HIS** | `GET /imaging-orders`, `GET /patients` | Chỉ **tra cứu**; nút "Cập nhật" khóa vì chưa có endpoint đồng bộ HIS (H-03 [HOÃN]) |
| **Xử lý lệch dữ liệu** (`ResolveConflictDialog`, route `/conflicts`) | `GET /identity-conflicts`, `POST /identity-conflicts/{id}/resolution`, `GET /patients/{id}` | `KEEP_RIS` không đổi gì; `TAKE_HIS`/`MANUAL_EDIT` **đổi hồ sơ `patient`** và ghi `audit_log` kèm `before_value`/`after_value` (backend áp, không phải Frontend) |

Mã lỗi backend được dịch sang câu người dùng đọc được trong `features/studies/components/AddStudyModal.tsx`
(`messageFor`): `409 PATIENT_DUPLICATE_CODE`, `409 PATIENT_SUSPECTED_DUPLICATE`,
`409 PATIENT_SUSPECTED_DUPLICATE_PHONE`, `400 VALIDATION_ERROR`, `403`. Trùng số điện thoại có hai mức:
chỉ trùng số → **cảnh báo mềm** (khi rời ô Điện thoại, `GET /patients?phone=`, có nút "Dùng hồ sơ này");
trùng cả số, họ tên và ngày sinh → backend chặn 409. Quy tắc chuẩn hóa chép ở `shared/lib/patientDuplicate.ts`
(nguồn thật: `rule.PatientDuplicateRule`). Không có quyền thì **không gọi API** — nút bị khóa từ trước.

## Thông báo và thoát khi đang sửa (quy ước chung cho mọi thao tác lớn)

Áp dụng cho mọi thao tác **ghi** hoặc **mang dữ liệu ra ngoài**: tạo/sửa bệnh nhân và chỉ định, chuyển
trạng thái ca (T2…T10), lưu nháp / chốt / duyệt báo cáo, in phiếu, tải PDF, tải/in danh sách, đăng xuất.

1. **Xong thì báo.** Thành công: thông báo xanh ở **góc trên bên phải**, **tự tắt sau 4 giây** (`shared/ui/Toast`,
   `toast.success(tiêu đề, [dòng chi tiết])`). Thất bại: thông báo đỏ cùng vị trí, để lâu hơn (8 giây) vì phải
   đọc được lý do; lỗi vẫn hiện thêm ngay trong hộp thoại. Cảnh báo (vàng) cho trường hợp lưu một phần hoặc bị
   chặn. Không dùng `alert()` của trình duyệt.
2. **Đang sửa mà thoát thì hỏi.** Đóng hộp thoại bằng nút X, phím Esc, bấm ra ngoài hoặc nút "Hủy"/"Đóng" khi đã
   có thay đổi chưa lưu → hiện hộp "Thoát mà không lưu?" (`shared/ui/ConfirmDialog`, hook `useConfirmClose`) với
   hai nút: **Thoát** và **Tiếp tục sửa** (nút an toàn, được focus sẵn). Chưa sửa gì thì đóng ngay, không hỏi.
   Sau khi **lưu thành công** thì đóng thẳng, không hỏi lại.

| Hộp thoại | Khi nào coi là "đang sửa" |
|---|---|
| `AddStudyModal` | Có trường nào khác bản nguyên trạng lúc mở (khoa/bác sĩ mặc định không tính) |
| `UpdateStudyModal` | Có ít nhất một trường trong bảng so sánh đã đổi |
| `ReportModal` | Đã gõ nội dung báo cáo chưa "Lưu nháp" (cờ `dirty`) |
| `StudyTransitionDialog` | Đã gõ lý do |
| `UploadImagesModal` | Đã chọn ít nhất một file mà chưa tải lên xong |
| `ClinicalModal`, `PrintModal`, `UpdateFromHisModal` | Chỉ xem/tra cứu — không hỏi |

Cách dùng cho hộp thoại mới: `const guard = useConfirmClose(open, dirty, onClose)`; truyền `guard.requestClose`
cho `Modal.onClose` và nút "Hủy"; đặt `{guard.dialog}` cạnh `<Modal>`; sau khi lưu xong gọi thẳng `onClose`.
Kiểm bằng `Test_cases/.../ConfirmExitAndToastTest.java` (Playwright): vị trí góc trên phải, tự tắt trong ~4 giây,
Esc/X/bấm ra ngoài đều hỏi, hộp thoại chưa sửa đóng ngay.

## Tải ảnh MRI lên PACS (`UploadImagesModal`)

Nút **"Tải ảnh lên"** ở panel bên phải (`PatientPanel`), ngay trước "Đánh dấu đã có ảnh" / "Xem ảnh
chụp" — đó là thứ tự thao tác thật: có ảnh trong PACS trước, rồi mới chuyển trạng thái hoặc mở viewer.
Ca đã có ảnh thì nhãn đổi thành "Tải thêm ảnh".

Đặc tả: `doc/07-pacs-dicom.md` mục 5.3 · contract: `doc/api/openapi.yaml`, operationId
`uploadStudyImages`.

**Đây là đường phụ.** Đường bình thường là máy chụp gửi ảnh **thẳng vào PACS** bằng C-STORE
(`doc/07` mục 5.1); màn này dùng khi máy không nối được PACS, khi nhận đĩa/USB từ nơi khác, hoặc cho
dữ liệu demo. Hộp thoại nói rõ điều đó ngay dòng đầu để không ai hiểu thành luồng chính.

**RIS không lưu ảnh** (R-02): file đi `trình duyệt → backend RIS → PACS`, RIS chỉ ghi lại
`study_instance_uid`. Trình duyệt **không** gọi thẳng Orthanc vì Orthanc/OHIF không được mở công
khai và vì mỗi lần đẩy ảnh phải ghi `audit_log` kèm `patient_id`.

Định dạng file nhận (`shared/lib/dicomFiles.ts`):

| Nhận | Không nhận (kèm lý do hiện trên từng dòng) |
|---|---|
| `.dcm`, `.dicom`, `.dic`, `.dcm30`, `.ima` | FreeSurfer `.mgz`, MINC `.mnc`, ANALYZE `.hdr`, Philips `.par`/`.rec`, NRRD, MetaImage — đổi sang NIfTI hoặc DICOM trước (`dcm2niix`, 3D Slicer…) |
| File **không có phần mở rộng** (máy chụp hay xuất `IM_0001`, `I10`) — nhận diện bằng magic `DICM` | PNG/JPEG/BMP/TIFF — không có tag định danh nên PACS không nối được về ca chụp |
| `.zip` chứa cả một chuỗi (PACS tự giải nén) | `.rar`, `.7z`, `.tar`, `.gz`; `.pdf` (dùng mục Báo cáo) |
| **NIfTI** `.nii` / `.nii.gz` — RIS tự chuyển sang DICOM, xem mục dưới | |

Trước khi gửi, trình duyệt đọc **header** từng file (`shared/lib/dicom.ts` — chỉ ~256 KB đầu file,
**không bao giờ** đọc pixel data) để hiện bảng xem trước và cảnh báo:

- file không có magic `DICM` → loại ngay, nói rõ lý do, không chặn các file còn lại;
- nhiều `StudyInstanceUID` hoặc nhiều `PatientID` trong cùng lần chọn → rất có thể lẫn file của ca khác;
- `StudyInstanceUID` trong file khác UID ca chụp đang có trong RIS → PACS sẽ lưu thành study khác;
- `Modality` không phải `MR` → cảnh báo nhưng vẫn cho tải (ca có thể là CT/CR trong demo).

### NIfTI → DICOM (BraTS và các bộ ảnh nghiên cứu)

Bộ ảnh MRI dùng cho phần AI phát hành dưới dạng NIfTI, không phải DICOM. Chọn một file `.nii` /
`.nii.gz` thì dòng đó hiện kích thước thể tích (`240×240×155 · float32`) kèm nút **"Chuyển sang
DICOM"**; chuyển xong mới gửi lên được. Đặc tả đầy đủ: `doc/07-pacs-dicom.md` mục 5.3.1.

Lý do không gửi thẳng file `.nii` **không phải** định dạng container, mà là NIfTI **không có tag
định danh** — không `PatientID`, không `AccessionNumber` — nên study vào PACS sẽ mồ côi, không nối
về ca chụp được. Vì vậy bộ chuyển đổi lấy **toàn bộ danh tính từ hồ sơ RIS của ca đang chọn**, không
lấy từ file; `StudyInstanceUID` dùng lại UID ca chụp nếu đã có, chưa có thì sinh mới dạng
`2.25.<UUID>` và trả về để RIS ghi lại. File 4D (BraTS gộp 4 chuỗi xung) ra **4 series riêng**.

Ảnh sinh ra đánh dấu `ImageType = DERIVED\SECONDARY` + `DerivationDescription` ghi tên file nguồn:
đây là ảnh **dẫn xuất**, không phải ảnh gốc từ máy chụp.

Ba chỗ dễ sai, đã có test khóa lại (`shared/lib/niftiToDicom.test.ts`):

- **hệ tọa độ** — NIfTI dùng RAS, DICOM dùng LPS, phải đảo dấu hai trục đầu; bỏ bước này thì ảnh bị
  lật trái–phải và viewer ghi nhãn L/R sai;
- **voxel float** — DICOM MR không có kiểu voxel số thực, nên co về 16-bit kèm
  `RescaleSlope`/`RescaleIntercept` (viewer nhân lại ra giá trị gốc); min/max tính trên cả thể tích
  để cuộn qua các lát không nhảy độ sáng;
- **chiều ảnh** — `Rows = ny`, `Columns = nx`, `PixelSpacing = [dj, di]`.

Ba ô [CHƯA CHỐT] của `doc/07` được xử lý theo hướng **không khẳng định sai**, chốt lại thì mỗi câu
chỉ sửa một hàm trong `niftiToDicom.ts`: ngày sinh chỉ có năm → để trống `PatientBirthDate` kèm cảnh
báo, không bịa ngày (P-04); giới tính `U` → ghi rỗng, không ghi `O` vì `O` nghĩa là "giới tính khác"
(P-05); tách họ/tên → ghi cả chuỗi vào thành phần đầu (P-03).

Giới hạn: chỉ đọc NIfTI-1 một file, 3D/4D, 8 kiểu voxel số nguyên/thực hay gặp. NIfTI-2, cặp
`.hdr`/`.img` rời, ảnh RGB, ảnh >4 chiều đều báo lỗi rõ chứ không đọc sai. `.nii.gz` giải nén bằng
`DecompressionStream` của trình duyệt. Chuyển đổi chạy trong tab nên thể tích rất lớn có thể hết bộ
nhớ — thông báo nói rõ khi gặp.

Tiến độ gửi lấy từ `XMLHttpRequest.upload.onprogress` (`shared/api/http.ts`, `requestUpload`) — một
chuỗi MRI nặng hàng trăm MB nên cần thanh tiến độ và nút **"Hủy tải lên"** (`AbortController`).

**Không tự chuyển trạng thái:** tải xong, ca vẫn ở trạng thái cũ; người dùng phải bấm "Đánh dấu đã
có ảnh" (T2). Giữ đúng nguyên tắc không để máy tự chuyển trạng thái thay người.

Quyền: dùng lại `study.markReceived` (chỉ TECHNICIAN; ADMIN bỏ từ 2026-12-11) — cùng vai trò được đặt
`study_instance_uid` (`doc/06-rbac-matrix.md` mục 5). Không thêm permission mới vì ma trận quyền bị
`auth.test.ts` khóa vào `doc/06b` mục 1; nếu nhóm muốn tách riêng `study.uploadImage` thì phải sửa
tài liệu trước.

Test: `src/shared/lib/dicom.test.ts` (parser DICOM, luật nhận file),
`src/shared/lib/niftiToDicom.test.ts` (đọc NIfTI, chuyển đổi, đổi hệ RAS→LPS, rescale float,
P-03/P-04/P-05) và `src/features/studies/api/imageUploadApi.test.ts` (contract của endpoint trong
mock: 401/403/404/409/422, file rác bị loại, tiến độ, không tự đổi trạng thái).

## Quyền hiển thị nút

`src/shared/lib/auth.ts` là nguồn duy nhất, khớp `doc/06b-ui-permission-spec.md` mục 1.
`src/shared/lib/auth.test.ts` **khóa bảng này lại**: ma trận 20 permission × 5 vai trò và bảng
T2–T10 được chép tay từ tài liệu, nên sửa code mà quên sửa tài liệu (hoặc ngược lại) là test đỏ.

```bash
npm run test
```

## Chưa làm

- `POST /studies/{id}/images` (tải ảnh lên PACS) chạy ở cả hai chế độ: `mock` và `live` (backend cài
  2026-12-12, đẩy sang Orthanc bằng REST `POST /instances`). Tag lệch ca chụp thì ảnh **không gắn
  vào ca** và ghi `identity_conflict` (P-18, người dùng chọn); mock server chưa mô phỏng nhánh lệch
  này. `doc/07-pacs-dicom.md` mục 5.3.
- **Chọn quá 50 file DICOM lẻ trong một lần tải** ở chế độ `live` nhiều khả năng bị máy chủ từ chối: Tomcat giới hạn 50 phần
  mỗi request multipart, còn giao diện cho chọn tới 5000. Tạm thời nén thành một file `.zip`. Phát hiện khi review
  2026-12-25, chưa sửa.
- Chưa có refresh token: hết hạn (15 phút, bản compose demo 480 phút) là phải đăng nhập lại.
