# VR-RIS PACS — Đặc tả tích hợp PACS / DICOM

Tài liệu con của `README.md`, mục 6B ([T4–T5] Đặc tả tích hợp DICOM) và mục 6C ([T4–T5] Mapping DICOM tag ↔ trường RIS). Gom mọi thứ liên quan đến đường ảnh về một chỗ: ai nói chuyện với ai, bằng lệnh DICOM nào, và trường nào của RIS đi vào tag nào.

| Phiên bản | **0.1 — NHÁP, chưa điền hết** |
|---|---|
| Ngày | 2026-11-05 |
| Trạng thái | Bản khung. Nhiều ô còn **[CHƯA CHỐT]** vì phụ thuộc quyết định chưa có (AE Title, port, modality demo, quy tắc khi header lệch dữ liệu RIS). **Không dùng file này làm căn cứ để code** cho tới khi các ô [CHƯA CHỐT] được chốt |
| Tài liệu liên quan | `README.md` mục 2.2, 2.3, **2.7**, 2.5 · `01-scope.md` mục 2, IN-19, IN-23, H-01, H-02 · `02-erd.md` mục 4.3, 4.4, **4.9**, **4.11** |

> **Phạm vi trong 8 tuần:** chỉ mục 2 (nửa “thủ công/seed”), mục 3 (một phần), mục 6 và mục 9 là việc thật phải làm. Mục 4 (MWL), mục 5 (C-STORE từ máy thật) và mục 8 là **đặc tả cho giai đoạn sau** (H-01, H-02) — viết trong 8 tuần vì chúng ràng buộc schema, không vì sẽ code ngay. Lý do giống hệt lý do viết đặc tả HL7 sớm (`01-scope.md` mục 4.1).

---

## 1. Vai trò từng thành phần

| Thành phần | Là gì | Làm gì trong đường ảnh | **Không** làm gì |
|---|---|---|---|
| **Máy chụp** (modality: CT / CR / MR / US) | Thiết bị tạo ảnh. Trong đồ án: giả lập bằng **dcm4che CLI** | Lấy danh sách ca cần chụp (**C-FIND** vào MWL), chụp, **ghi header DICOM**, gửi ảnh (**C-STORE**) vào PACS | Không gọi RIS qua REST, không gửi ảnh qua RIS |
| **Orthanc** (PACS server) | Nơi lưu ảnh DICOM. Nguồn ảnh duy nhất của hệ thống | Nhận ảnh qua C-STORE, lưu, phục vụ ảnh ra qua **DICOMweb** (QIDO-RS / WADO-RS / STOW-RS) | **Không chứa logic nghiệp vụ.** Không biết trạng thái ca chụp, không biết ai được xem study nào |
| **OHIF** (viewer) | Giao diện xem ảnh, chạy trong trình duyệt | Nhận `StudyInstanceUID` qua deep-link → gọi DICOMweb vào Orthanc → hiển thị | **Không đọc file từ đĩa.** Không tự sinh kết quả. Không phải nơi ghi audit log |
| **RIS** | Hệ thống nghiệp vụ | Sinh `accession_number`, giữ `study_instance_uid`, **sinh deep-link** mở OHIF, **ghi `audit_log` `VIEW_IMAGE`**, (sau này) phục vụ MWL cho máy chụp | Không lưu, không xử lý, không proxy ảnh DICOM — kể cả thumbnail (`01-scope.md` R-02) |

**Hai đường biên phải nhớ:**

1. **PACS không nói chuyện trực tiếp với HIS.** Không có đường nào giữa hai hệ thống này. HIS ↔ RIS đi bằng **HL7 v2**; RIS ↔ PACS/máy chụp đi bằng **DICOM**. RIS là chỗ duy nhất biết cả hai. Giá trị bắc cầu là `accession_number` (mục 7).
2. **PACS không biết ai gọi nó** (README 2.7). Nó chỉ thấy một yêu cầu DICOMweb cho một study. Mọi phân quyền và mọi audit về việc *xem ảnh* phải làm ở RIS (`02-erd.md` mục 4.11).

```mermaid
flowchart LR
    HIS["HIS / Mock HIS"]
    RIS[RIS]
    MOD["Máy chụp<br/>(dcm4che CLI)"]
    PACS[("Orthanc<br/>PACS")]
    OHIF["OHIF Viewer"]

    HIS -- "HL7 v2 (ORM / ORU)" --> RIS
    RIS -. "MWL: C-FIND — HOÃN H-01" .-> MOD
    MOD -- "C-STORE" --> PACS
    RIS -- "deep-link StudyInstanceUID" --> OHIF
    OHIF -- "DICOMweb" --> PACS
    PACS -. "báo study mới — HOÃN H-02" .-> RIS
```

> Nét đứt = **[HOÃN]** (chưa có trong 8 tuần). Chú ý sơ đồ **không có** đường nào giữa `HIS` và `PACS` — đó không phải thiếu sót mà là đường biên: hai hệ thống này không bao giờ nói chuyện trực tiếp.

---

## 2. Luồng ảnh: trong 8 tuần vs. luồng đích

### 2.1. Trong 8 tuần — thủ công / seed

Không có MWL, không có webhook. `study_instance_uid` vào DB **bằng tay hoặc bằng seed** (`01-scope.md` mục 2).

```mermaid
sequenceDiagram
    autonumber
    actor KTV as KTV (người demo)
    participant RIS
    participant CLI as dcm4che CLI
    participant PACS as Orthanc
    actor BS as Bác sĩ CĐHA hoặc lâm sàng
    participant OHIF

    KTV->>RIS: Tạo bệnh nhân + chỉ định + ca chụp
    RIS->>RIS: Sinh accession_number (ERD 4.3)
    KTV->>CLI: storescu đẩy study DICOM công khai vào PACS
    CLI->>PACS: C-STORE
    KTV->>RIS: Nhập tay study_instance_uid + chuyển sang "Chưa đọc"
    BS->>RIS: Bấm "Xem ảnh" (worklist hoặc tab 3 lâm sàng)
    RIS->>RIS: Ghi audit_log VIEW_IMAGE, ghép URL từ ConfigMap
    RIS-->>BS: Mở OHIF bằng deep-link
    BS->>OHIF: Xem
    OHIF->>PACS: DICOMweb (QIDO-RS / WADO-RS)
```

**Bước 5 là bước làm tay quan trọng nhất của bản demo.** Hai việc trong một bước: nhập `study_instance_uid` và chuyển trạng thái. Tự động hoá bước này là **H-02**, không làm trong 8 tuần (README mục 2.3, `01-scope.md` mục 6 bước 4).

[CHƯA CHỐT] **Chưa chốt:** nhập `study_instance_uid` ở đâu trên giao diện — thêm ô vào form “Cập nhật ca chụp” (README 3.4), hay chỉ sửa trực tiếp trong seed data. Ảnh hưởng IN-03/IN-04.

### 2.2. Luồng đích (sau 8 tuần)

Hai thứ đổi so với trên, đúng hai hạng mục [HOÃN]:

| # | Việc | Thay cho | Hạng mục |
|---|---|---|---|
| 1 | Máy chụp **C-FIND** vào MWL của RIS để lấy ca cần chụp; RIS trả về danh sách → máy chụp **tự ghi** đúng `AccessionNumber`, `PatientID`, tên, ngày sinh vào header | Người dùng nhập tay thông tin vào máy (nguồn sai chính tả / sai danh tính) | **H-01** |
| 2 | Orthanc **báo RIS có study mới** → RIS đối chiếu `AccessionNumber` → điền `study_instance_uid` và tự chuyển `SCHEDULED → UNREAD` | Bước 5 làm tay ở 2.1 | **H-02** |

```mermaid
sequenceDiagram
    autonumber
    participant RIS
    participant MOD as Máy chụp
    participant PACS as Orthanc

    MOD->>RIS: C-FIND (Modality Worklist)
    RIS-->>MOD: Danh sách ca: PatientID, tên, DOB, AccessionNumber, Modality
    MOD->>MOD: Chụp — ghi header DICOM từ dữ liệu MWL
    MOD->>PACS: C-STORE
    PACS->>RIS: Báo study mới (StudyInstanceUID + AccessionNumber)
    RIS->>RIS: Khớp theo AccessionNumber → điền study_instance_uid → UNREAD
```

> **Vì sao H-01 làm trước H-02:** nếu máy chụp không lấy `AccessionNumber` từ MWL thì bước “khớp theo `AccessionNumber`” ở H-02 không có gì để khớp. Thứ tự phụ thuộc này đã ghi ở `01-scope.md` mục 4 (điều kiện kích hoạt H-02 là “sau H-01”).

[CHƯA CHỐT] **Chưa chốt:** Orthanc báo RIS bằng cách nào — plugin Lua `OnStoredInstance` gọi webhook REST, hay RIS poll QIDO-RS theo chu kỳ. Quyết định ở H-02, không chặn 8 tuần.

---

## 3. AE Title và port

**AE Title** = tên định danh của một đầu mối DICOM trên mạng. Hai bên phải khai AE Title **và** địa chỉ của nhau trước khi nói chuyện được — đây là phần cấu hình hay sai nhất khi dựng PACS.

### 3.1. Bảng AE Title — [CHƯA CHỐT] TOÀN BỘ LÀ ĐỀ XUẤT, CHƯA CHỐT

| Thành phần | AE Title đề xuất | Vai trò DICOM | Port DICOM | Port DICOMweb / HTTP |
|---|---|---|---|---|
| **Orthanc** (PACS) | `VRRIS_PACS` | SCP (nhận C-STORE), SCP (QIDO/WADO) | `4242` (mặc định Orthanc) | `8042` (mặc định Orthanc) |
| **RIS** (MWL provider) | `VRRIS_RIS` | SCP cho C-FIND Modality Worklist | [CHƯA CHỐT] chưa chọn (`11112` thường dùng) | — (REST của RIS đi qua Ingress) |
| **Máy giả lập CR** | `SIM_CR01` | SCU (gửi C-STORE), SCU (C-FIND) | — (chỉ là client) | — |
| **Máy giả lập CT** | `SIM_CT01` | SCU (gửi C-STORE), SCU (C-FIND) | — (chỉ là client) | — |

**Ghi chú:**

- `4242` và `8042` là **mặc định của image Orthanc**, không phải lựa chọn của nhóm — giữ mặc định để đỡ cấu hình. Cổng DICOM “chuẩn” là `104` (cần quyền root) hoặc `11112` (IANA, không cần root).
- Trong cụm k8s, các cổng này là **Service port trong namespace `vr-ris`**, không expose ra ngoài (nguyên tắc bất biến ở README mục 0). DICOM là **socket thuần, không phải HTTP** → cần Service riêng, **không đi qua Ingress** — cùng vấn đề đã ghi cho MLLP ở `01-scope.md` mục 4.1.
- AE Title theo chuẩn DICOM: tối đa **16 ký tự**, nên tránh tên dài. Thực tế hay dùng chữ in hoa + gạch dưới.
- `device.ae_title` và `device.station_name` trong ERD (`02-erd.md`) là chỗ lưu các giá trị này. Trong 8 tuần **để trống** — điền khi làm H-01.
- CR và CT là modality demo **đề xuất** (`01-scope.md` mục 8 câu 9) — [CHƯA CHỐT] **chưa được nhóm xác nhận**. Nếu đổi modality thì bảng này đổi theo.

[CHƯA CHỐT] **Chưa chốt:** có bật xác thực của Orthanc (`RegisteredUsers`) và whitelist AE Title (`DicomModalities`, `DicomAlwaysAllowStore`) hay để mở trong mạng nội bộ cụm. Liên quan mục 6.

---

## 4. Modality Worklist (C-FIND) — mapping RIS → DICOM tag

> **[HOÃN] H-01.** Đặc tả viết trong 8 tuần vì nó quyết định trường nào của RIS phải có **trước** khi chụp — nếu thiếu thì sau này phải sửa schema.

Máy chụp gửi C-FIND; RIS trả về mỗi ca cần chụp thành một bản ghi. Các tag tối thiểu:

| Tag DICOM | Tên tag | VR | Nguồn trong RIS | Ghi chú |
|---|---|---|---|---|
| (0010,0020) | `PatientID` | LO | `patient.patient_code` | Khóa đối chiếu chính, giống PID-3 (`02-erd.md` 4.9) |
| (0010,0010) | `PatientName` | **PN** | `patient.full_name` | [LƯU Ý] **PN có 5 thành phần** `Họ^Tên^Đệm^Tiền tố^Hậu tố`. RIS lưu **một chuỗi** → cần quy tắc tách. [CHƯA CHỐT] **chưa chốt** — xem 4.1 |
| (0010,0030) | `PatientBirthDate` | **DA** | `patient.date_of_birth` | [LƯU Ý] DA = **`YYYYMMDD` đủ ngày**, không có dạng ngắn. Ca `dob_precision = 'YEAR'` không biểu diễn trung thực được. [CHƯA CHỐT] **chưa chốt** — xem 4.2 |
| (0010,0040) | `PatientSex` | CS | `patient.gender` | DICOM chỉ nhận `M` / `F` / `O` (hoặc rỗng). RIS có thêm `U` → [CHƯA CHỐT] map `U` thành `O` hay để rỗng |
| (0008,0050) | `AccessionNumber` | SH | `study.accession_number` | **Khóa nối ba chiều** (mục 7). SH ≤ 16 ký tự — quy ước `YYYYMMDD`+5 số ở `02-erd.md` 4.3 là **13 ký tự**, vừa |
| (0032,1060) | `RequestedProcedureDescription` | LO | `service_item.name` | Tên dịch vụ CĐHA |
| (0040,0001) | `ScheduledStationAETitle` | AE | `device.ae_title` | Máy nào được chụp ca này. Máy chụp thường **lọc C-FIND theo tag này** để chỉ lấy ca của mình |
| (0008,0060) | `Modality` | CS | `service_item.modality` | `CT` / `MR` / `CR` / `DX` / `US` |

**Các tag nhóm MWL cần xem thêm (chưa liệt kê đủ ở bản v0.1 này)** [CHƯA CHỐT]: `ScheduledProcedureStepStartDate` (0040,0002) và `…StartTime` (0040,0003) — nguồn là `study.scheduled_at`; `ScheduledPerformingPhysicianName` (0040,0006); `RequestedProcedureID` (0040,1001); `ScheduledProcedureStepID` (0040,0009). Cần đối chiếu với đúng cấu trúc sequence `ScheduledProcedureStepSequence` (0040,0100) của chuẩn trước khi chốt.

### 4.1. [CHƯA CHỐT] Quy tắc ghép / tách `PatientName` (PN)

RIS lưu họ tên là một chuỗi (`patient.full_name`); DICOM PN và HL7 PID-5 đều **tách thành phần**. Cần một quy tắc duy nhất dùng cho cả hai, nếu không sẽ có hai cách tách khác nhau và sinh lệch dữ liệu.

- Với tên tiếng Việt, “họ” là từ đầu, “tên” là từ cuối, phần giữa là tên đệm — nhưng họ ghép (ví dụ họ hai âm) và tên đệm nhiều từ làm quy tắc này không chắc đúng.
- Lựa chọn an toàn: đưa **toàn bộ chuỗi vào thành phần đầu** (`Nguyen Van A^^^^`) và chấp nhận viewer hiển thị trong ô “họ”.
- [CHƯA CHỐT] **Chưa chốt.** `02-erd.md` 4.9 đã ghi “PID-5 ghép họ tên là nguồn lệch dữ liệu được dự đoán trước, phải có test case riêng”. Quy tắc chốt ở đây phải dùng cho **cả HL7 và DICOM**.

### 4.2. [CHƯA CHỐT] Ngày sinh khi chỉ biết năm (liên hệ `02-erd.md` 4.2)

| Cách | Hệ quả |
|---|---|
| Ghi `19580101` | Header DICOM **nói sai**: trông như biết ngày chính xác. Hệ thống khác đọc header sẽ tính tuổi như tuổi chính xác |
| Để **trống** tag (0010,0030) | Trung thực, nhưng viewer có thể hiển thị tuổi rỗng hoặc **“0”** → đúng lỗi “Tuổi 0” ở README 2.5, lần này ở phía ảnh |
| Ghi `19580101` **và** ghi `PatientAge` (0010,1010) dạng `068Y` | Thêm một nguồn dữ liệu nữa phải giữ đồng bộ; `PatientAge` là tuổi **lúc chụp**, không tự cập nhật |

[CHƯA CHỐT] **Chưa chốt.** Đây là chỗ sinh lỗi được dự đoán trước, phải có test case riêng — `01-scope.md` mục 6 bước 10 yêu cầu **không ca nào ra “Tuổi 0”**.

[LƯU Ý] **Lưu ý không sửa được về sau:** header DICOM đã nằm trong PACS thì **sửa dữ liệu trong RIS không làm đổi ảnh** (README 2.7). Quy tắc này phải chốt **trước** khi bật MWL, không phải sau.

---

## 5. C-STORE — đẩy ảnh vào PACS

Trong 8 tuần đây là bước duy nhất của đường ảnh chạy thật, và chạy bằng tay (`01-scope.md` mục 6 bước 4).

### 5.1. Lệnh mẫu (dcm4che)

```bash
# Gửi cả một thư mục study vào Orthanc
storescu \
  -c VRRIS_PACS@localhost:4242 \
  --bind SIM_CR01 \
  /duong/dan/toi/study-tcia-da-an-danh/
```

- `-c <AE Title bên nhận>@<host>:<port>` — đầu mối nhận (Orthanc, mục 3.1).
- `--bind <AE Title bên gửi>` — AE Title của máy giả lập; Orthanc có thể từ chối nếu chưa whitelist (mục 3.1).
- Kiểm tra kết nối trước khi gửi: `echoscu -c VRRIS_PACS@localhost:4242` (C-ECHO — “ping” của DICOM).

[CHƯA CHỐT] **Chưa kiểm chứng:** lệnh trên là dạng chuẩn của `storescu`, **chưa chạy thử** trong dự án này (Orthanc chưa được dựng — tuần 7). Cú pháp cờ cần đối chiếu lại với bản dcm4che thực dùng. Rủi ro “ảnh DICOM mẫu không tương thích Orthanc/OHIF” đã ghi ở README 7.4, cách giảm là **thử mở 1 study mẫu ngay tuần 4–5**.

### 5.3. [NHÁP] Đường phụ — tải ảnh lên từ giao diện RIS

Thêm 2026-12-05 cùng nút **"Tải ảnh lên"** ở panel bên phải của worklist (`Frontend/README.md`).
Đây là **đường phụ**, không thay C-STORE ở mục 5.1: dùng khi máy chụp không nối được PACS, khi nhận
đĩa/USB từ cơ sở khác, và cho dữ liệu demo của đồ án.

```
Trình duyệt (KTV)                RIS backend                      PACS (Orthanc)
     │  multipart/form-data           │                                  │
     ├──  POST /studies/{id}/images ─▶│                                  │
     │                                │ đọc tag định danh                │
     │                                │ ghi audit_log UPLOAD_IMAGE       │
     │                                ├── POST /instances (hoặc STOW-RS)▶│
     │                                │◀── 200 + StudyInstanceUID ───────┤
     │                                │ UPDATE studies.study_instance_uid│
     │◀── 200 StudyImageUploadResult ─┤   (KHÔNG lưu file xuống đĩa RIS) │
```

Vì sao đi qua backend chứ không gọi thẳng Orthanc từ trình duyệt:

- Orthanc và OHIF **không được mở công khai** (README mục 0) — trình duyệt người dùng không có
  đường tới Orthanc ngoài cụm;
- mỗi lần đẩy ảnh phải ghi `audit_log` kèm `patient_id` (`09-bao-mat-toan-ven-du-lieu.md` mục 2.2);
- backend là chỗ kiểm lại vai trò (chỉ `TECHNICIAN` — `06-rbac-matrix.md` mục 5) và kiểm tag định danh khớp ca chụp.

**Giữ nguyên nguyên tắc bất biến:** RIS **không lưu** ảnh DICOM — backend nhận, chuyển tiếp sang
PACS, rồi chỉ giữ `study_instance_uid` (R-02). Tải ảnh lên **không** tự chuyển trạng thái ca: T2
("Đánh dấu đã có ảnh") vẫn là bước người dùng bấm (`03-state-machine.md`).

Định dạng nhận: file DICOM (`.dcm`, `.dicom`, `.ima`, hoặc **không có phần mở rộng** — máy chụp và
máy ghi đĩa hay xuất dạng `IM_0001`, `I10`), `.zip` chứa cả một chuỗi (Orthanc tự giải nén), và
**NIfTI** (`.nii`, `.nii.gz`) qua bước chuyển đổi ở mục 5.3.1. **Không** nhận ANALYZE, MINC,
PAR/REC, NRRD, MetaImage, PNG/JPEG: mỗi định dạng cần một bộ đọc riêng, và cách thường làm là đổi
sang NIfTI hoặc DICOM trước (`dcm2niix`, 3D Slicer…).

Contract: `doc/api/openapi.yaml`, operationId `uploadStudyImages`. Frontend chạy được ở cả `mock` và
`live`. **Backend đã cài 2026-12-12** (`StudyImageServiceImpl`, `OrthancPacsGateway`):

- Đẩy từng file sang Orthanc bằng REST `POST /instances` (body là file DICOM thô), rồi `GET /studies/{id}`
  để đọc `StudyInstanceUID`, `AccessionNumber`, `PatientID`. Orthanc là bên đọc và kiểm file, nên backend
  không cần thư viện DICOM (P-19). File `.zip` do backend mở ra, bỏ `__MACOSX`, file ẩn, `DICOMDIR`.
- [LƯU Ý] **Tối đa 50 file mỗi lần tải** (đo 2026-12-25): mỗi file là một phần multipart, Tomcat mặc định chặn từ phần thứ 51 và trả `413` với câu báo "vượt giới hạn dung lượng" dù file rất nhỏ. Chuỗi MRI thường có hàng trăm ảnh, nên hiện phải nén thành `.zip`. Cách sửa: đặt `server.tomcat.max-part-count`.
- Giới hạn: 1 GB mỗi file, 2 GB mỗi lần (`spring.servlet.multipart.*`, nginx `client_max_body_size 2g`,
  tắt `proxy_request_buffering`). Mặc định của Spring chỉ 1 MB/10 MB — từng làm mọi lần tải MRI thật bị cắt
  kết nối, trình duyệt chỉ báo "Không gọi được máy chủ khi tải ảnh lên".
- Địa chỉ PACS: `APP_PACS_BASE_URL` (Compose: `http://orthanc:8042`; k8s: ConfigMap `backend-config`).
- Chỉ `TECHNICIAN` được gọi; ghi `audit_log` hành động `UPLOAD_IMAGE` kèm `patient_id`.
- **Lệch định danh (P-18, người dùng chọn 2026-12-12):** study ở PACS có `AccessionNumber`, `PatientID` hoặc
  `StudyInstanceUID` khác ca chụp thì **không gắn** vào ca, ghi `identity_conflict` (`source = MANUAL`) và liệt
  kê trong `rejected`. Ảnh đã nằm ở PACS và RIS không xóa. Xử lý ở màn "Danh sách lệch dữ liệu": `KEEP_RIS`
  dùng được cho mọi trường; `TAKE_HIS`/`MANUAL_EDIT` chỉ áp tự động cho `patient_code`, còn
  `accession_number`/`study_instance_uid` trả 422 (chưa hỗ trợ áp dụng tự động).
- Chưa làm: xóa study lệch khỏi PACS; giữ kết nối DB suốt lúc đẩy file (`@Transactional` bao cả request)
  — ổn với một người dùng, cần tách giao dịch nếu nhiều KTV tải đồng thời.

#### 5.3.1. [NHÁP] NIfTI → DICOM, chuyển ngay trong trình duyệt

Thêm 2026-12-05. Bộ ảnh MRI dùng cho phần AI của đồ án (BraTS và các bộ nghiên cứu khác, `11-ai-design.md`)
phát hành dưới dạng **NIfTI**, không phải DICOM. Trước đây màn tải ảnh từ chối thẳng các file này,
nghĩa là không có đường nào đưa dữ liệu AI vào PACS từ giao diện.

Vấn đề thật **không phải định dạng container** mà là **thiếu tag định danh**: NIfTI chỉ có khối
voxel + ma trận hướng, không có `PatientID`, không có `AccessionNumber`, không có `StudyInstanceUID`.
Đẩy nguyên vào PACS thì study nằm đó mồ côi, không khóa nối nào về ca chụp trong RIS (mục 7.4).

Cách giải quyết: Frontend chuyển NIfTI sang DICOM ngay trong trình duyệt
(`Frontend/src/shared/lib/nifti.ts` + `dicomWrite.ts` + `niftiToDicom.ts`), và **mọi tag định danh
lấy từ hồ sơ RIS của ca đang chọn**, không lấy từ file:

| Tag DICOM | Nguồn |
|---|---|
| (0010,0020) `PatientID` | `patient.patient_code` |
| (0010,0010) `PatientName` | `patient.full_name` (UTF-8, `SpecificCharacterSet = ISO_IR 192`) |
| (0008,0050) `AccessionNumber` | `study.accession_number` — khóa RIS ↔ PACS (mục 7.4) |
| (0020,000D) `StudyInstanceUID` | `study.study_instance_uid` nếu đã có; chưa có thì **sinh mới** dạng `2.25.<UUID>` (PS3.5 B.2) và trả về để RIS ghi lại |
| (0020,000E) `SeriesInstanceUID` | sinh mới, **một series cho mỗi thể tích** — file 4D của BraTS (4 chuỗi xung trong một file) ra 4 series |
| (0008,0008) `ImageType` | `DERIVED\SECONDARY` cố định, kèm (0008,2111) `DerivationDescription` ghi tên file nguồn |

Ba điểm kỹ thuật dễ sai, đã xử lý và có test khóa lại:

1. **Hệ tọa độ.** NIfTI dùng **RAS**, DICOM dùng **LPS** — phải đảo dấu hai trục đầu của ma trận
   affine khi sinh (0020,0037) `ImageOrientationPatient` và (0020,0032) `ImagePositionPatient`.
   Bỏ bước này thì ảnh vào PACS bị lật trái–phải và trước–sau, viewer ghi nhãn L/R **sai**.
   Ưu tiên `sform`, rồi `qform` (quaternion), cuối cùng mới tới `pixdim` — không có cả `sform` lẫn
   `qform` thì cảnh báo nhãn giải phẫu có thể không đúng.
2. **Voxel số thực.** MR Image Storage không có kiểu voxel float, mà BraTS thường là `float32`.
   Dữ liệu được co về 16-bit nguyên **kèm (0028,1053) `RescaleSlope` / (0028,1052) `RescaleIntercept`**
   — viewer nhân lại ra đúng thang giá trị gốc, sai số chỉ còn nửa bậc lượng tử (~1.5e-5 với thang
   0–1). Min/max tính trên **cả thể tích**, không phải từng lát, nếu không thì cuộn qua các lát thấy
   độ sáng nhảy. Dữ liệu vốn đã là 16-bit nguyên thì copy thẳng, `RescaleSlope = 1`.
3. **Chiều ảnh.** `Rows` = `ny`, `Columns` = `nx`; (0028,0030) `PixelSpacing` = `[khoảng cách giữa
   các hàng, giữa các cột]` = `[dj, di]`. Đảo hai giá trị này thì ảnh không vuông sẽ méo.

Hai ô [CHƯA CHỐT] của chính tài liệu này được bộ chuyển đổi xử lý theo hướng **không khẳng định sai**,
nhóm chốt lại thì mỗi câu chỉ sửa một hàm:

- **P-04** (ngày sinh chỉ biết năm): để **trống** (0010,0030) `PatientBirthDate` kèm cảnh báo trên
  giao diện, thay vì bịa ngày `01` — header đã vào PACS thì không sửa lại được.
- **P-05** (`gender = 'U'`): ghi **rỗng**, không ghi `O`. Trong DICOM `O` nghĩa là "giới tính khác",
  khác hẳn "chưa biết".
- **P-03** (tách `PatientName`): chưa chốt nên **không đoán** — ghi cả họ tên vào thành phần đầu
  (family name), các thành phần sau để trống.

**Giới hạn đã biết:** chỉ đọc NIfTI-1 một file (`magic = "n+1"`), 3D hoặc 4D, 8 kiểu voxel số
nguyên/thực hay gặp. NIfTI-2, cặp `.hdr`/`.img` rời, ảnh RGB và ảnh >4 chiều đều báo lỗi rõ chứ
không đọc sai. `.nii.gz` giải nén bằng `DecompressionStream` của trình duyệt (không thêm thư viện).
Toàn bộ việc chuyển đổi chạy trong tab trình duyệt nên thể tích rất lớn có thể hết bộ nhớ — thông
báo nói rõ khi gặp.

**Về dữ liệu bệnh nhân thật:** ảnh nghiên cứu kiểu BraTS là ảnh của người thật đã ẩn danh, nhưng
NIfTI vốn **không chứa** tên tuổi, và ảnh sinh ra mang danh tính **giả lập trong RIS** — nên không
có dữ liệu định danh thật nào lọt vào PACS hay vào repo. Đây cũng là khác biệt so với rủi ro đã ghi
ở mục 9 với bộ DICOM TCIA (header TCIA **có** tên/mã của bộ dữ liệu gốc, phải ẩn trước khi dùng).

### 5.4. Tag Orthanc dùng để nhận diện

Orthanc xếp ảnh vào cây **Patient → Study → Series → Instance** dựa trên các UID trong header:

| Mức | Tag quyết định | VR | Ai sinh ra |
|---|---|---|---|
| Patient | (0010,0020) `PatientID` | LO | RIS (qua MWL) |
| **Study** | **(0020,000D) `StudyInstanceUID`** | UI | **Máy chụp** |
| Series | (0020,000E) `SeriesInstanceUID` | UI | Máy chụp |
| Instance | (0008,0018) `SOPInstanceUID` | UI | Máy chụp |

**Điểm quan trọng:** `StudyInstanceUID` do **máy chụp** sinh, không phải RIS. Đó là lý do `study.study_instance_uid` **nullable** trong ERD (`02-erd.md` 4.4) — RIS chỉ biết giá trị này **sau** khi ảnh đã tồn tại. Chiều ngược lại, `AccessionNumber` do **RIS** sinh và máy chụp ghi vào — nên nó là khóa để RIS tìm lại study của mình trong PACS (mục 7).

Orthanc còn gán **ID nội bộ riêng** (chuỗi hash) cho mỗi mức. [CHƯA CHỐT] Nhóm có lưu Orthanc ID vào RIS không — **đề xuất: không**, chỉ dùng `StudyInstanceUID` (chuẩn DICOM, không phụ thuộc vendor), để đổi PACS server không phải sửa dữ liệu.

---

## 6. Deep-link mở OHIF + kiểm soát truy cập

### 6.1. Hình thức URL

[OK] **Đã kiểm chứng bằng tay 2026-11-09** (chạy thật `ohif/viewer:v4.12.51.21579` + Orthanc + 2 ca test, xem mục 9.1) — khác với giả định ban đầu bên dưới:

```text
<OHIF_BASE_URL>/viewer/<study_instance_uid>
```

- `OHIF_BASE_URL` lấy từ **ConfigMap/env** (`APP_OHIF_BASE_URL` backend, `VITE_OHIF_BASE_URL` frontend mock), không hard-code và **không lưu trong DB** (`01-scope.md` IN-19 điểm 2, `02-erd.md` 4.4). DB chỉ giữ `study.study_instance_uid`.
- `study_instance_uid` nằm **trong path**, KHÔNG phải query string `?StudyInstanceUIDs=`. Bản OHIF đang dùng (`ohif/viewer:v4.12.51.21579`) dựng kiểu cũ ("ConnectedStandaloneRouting", khớp schema cấu hình `servers.dicomWeb` — xem mục 6.1.1), và route đó chỉ bắt path `/viewer/:studyInstanceUids`. Dùng dạng query string sẽ rơi vào route khác (nạp file đơn lẻ) và báo lỗi `Error: "No URL was specified. Use ?url=$yourURL"` — đây chính là lỗi đã gặp khi test tay IN-19 lần đầu.
- Code đã sửa theo dạng path ở cả hai nơi sinh URL: `Backend/src/main/java/com/vrris/pacs/service/impl/StudyServiceImpl.java` (`getViewerLink`) và `Frontend/src/shared/api/mock/mockClient.ts` (mock `/studies/:id/viewer-link`).
- [CHƯA CHỐT] **Vẫn chưa chốt theo chính sách nhóm:** nếu sau này đổi sang image OHIF khác (bản chính thức mới hơn, dùng kiến trúc "Modes") thì định dạng URL có thể đổi lại. Phần tìm hiểu này chỉ đúng cho **đúng bản image đang khoá** (`deploy/compose/docker-compose.full.yml`, `deploy/k8s/41-ohif.yaml`).

### 6.1.1. [OK] Không cần CORS: trình xem ảnh cùng địa chỉ với RIS

Orthanc không tự thêm header CORS (`HttpHeaders`/`ORTHANC_JSON` không có tác dụng, đã thử với Orthanc 1.13.0). Đến 2026-12-26 dự án dùng một nginx riêng (`orthanc-cors-proxy`, cổng `8044`) để thêm header; proxy đó đã gỡ. Nay OHIF, DICOMweb và AI đều nằm dưới `/api/xem-anh/` của chính RIS (mục 6.5), cùng origin nên không còn CORS.

[LƯU Ý] `deploy/k8s/41-ohif.yaml` (bản k8s) **chưa có cổng này**, nên trên k8s OHIF vẫn gặp lỗi CORS như cũ.

### 6.2. Hai cửa vào

| Cửa vào | Ai | Từ đâu | Hạng mục |
|---|---|---|---|
| (a) | Bác sĩ CĐHA, bác sĩ duyệt | Nút “Xem ảnh” ở **hàng worklist** | IN-23 |
| (b) | Bác sĩ lâm sàng | Nút “Xem ảnh” theo từng dịch vụ CĐHA ở **tab 3 modal lâm sàng** | IN-23 |

Cả hai sinh **cùng một dạng URL** và mở **cùng một OHIF**. Mô tả đầy đủ: **README mục 2.7**.

Ca chưa có `study_instance_uid` → nút **ẩn hoặc disable** ([CHƯA CHỐT] chọn ẩn hay disable: `README` mục 6E, việc Figma). Không mở viewer rỗng.

### 6.3. Kiểm soát truy cập

| Nguyên tắc | Vì sao |
|---|---|
| **RIS là nơi phân quyền**, không phải PACS | PACS không biết ai gọi (mục 1). Deep-link được sinh ở RIS → kiểm tra vai trò ở đó |
| **Ghi `audit_log` `VIEW_IMAGE`** trước khi trả URL | Nguyên tắc bất biến: mọi hành vi đọc dữ liệu bệnh nhân phải có audit. Chi tiết: `02-erd.md` mục 4.11 |
| **OHIF và Orthanc không mở công khai** | Nguyên tắc bất biến (README mục 0). Chỉ trong cụm local hoặc sau đăng nhập RIS |

[LƯU Ý] **Điểm bảo mật phải nêu trong báo cáo** (`01-scope.md` IN-19 điểm 3): URL ở 6.1 **không chứa thông tin xác thực**. Ai có `StudyInstanceUID` và tới được OHIF là xem được ảnh. Nên:

- Nếu OHIF mở ra Internet → `StudyInstanceUID` trở thành mật khẩu duy nhất bảo vệ ảnh bệnh nhân. Đây là kiểu lỗ hổng PACS thật hay gặp.
- Và người dùng mở URL dán tay (không qua RIS) sẽ **không để lại dòng audit nào** — RIS không biết việc đó xảy ra.

**Cách chặn đã cài (2026-12-26, người dùng yêu cầu xem ảnh được trên web): hướng 2**, chi tiết ở mục 6.5. Ba hướng từng cân nhắc:

| Hướng | Ưu | Nhược |
|---|---|---|
| Chỉ dựa vào mạng nội bộ cụm (không expose Service OHIF) | Đơn giản nhất, đủ cho đồ án | Ai vào được cụm là xem được mọi ảnh |
| Chặn ở Ingress bằng session RIS (auth subrequest) | Đúng nguyên tắc “sau đăng nhập RIS” | Phải cấu hình Ingress, OHIF phải cùng domain hoặc chịu CORS |
| RIS sinh **token ngắn hạn** gắn vào URL | Vá được chỗ URL bị dán lại | Phải có thành phần kiểm token trước Orthanc; OHIF không sửa được nên token phải đặt ở tầng proxy |

### 6.4. [OK] Tuỳ biến giao diện OHIF kiểu "nhẹ" (không fork source)

OHIF chạy trong hệ này là **image Docker đóng gói sẵn** (`ohif/viewer:v4.12.51.21579`), không phải mã nguồn nằm trong repo — xem mục 1. Khi cần thêm giao diện riêng (ví dụ panel AI sau này) có hai cách:

1. **Fork toàn bộ source** OHIF (`github.com/OHIF/Viewers`, kho rất lớn, Yarn/Lerna monorepo) rồi tự build lại image — tốn công bảo trì dài hạn, **chưa làm**.
2. **"Cách nhẹ" — extension nạp ngoài, đã làm và kiểm chứng 2026-11-09:** chính `index.html` của image này có sẵn một khối hướng dẫn (comment `<!-- EXTENSIONS -->`) cho phép nạp một file JS ngoài rồi đăng ký vào `window.config.extensions`, không cần sửa/build lại OHIF.

**Vị trí source + cách build:** `deploy/ohif-extensions/vr-ris-demo-panel/` (package riêng, `npm install && npm run build`). File build ra (`dist/vr-ris-demo-panel.bundle.js`) được chép thủ công vào `deploy/docker/ohif-extensions/` — thư mục này mount vào container qua service `ohif-viewer` trong `deploy/compose/docker-compose.full.yml` (`/usr/share/nginx/html/extensions/`, đọc-only). `deploy/docker/ohif-app-config.js` dùng `document.write` để chèn thẻ `<script>` nạp file đó rồi gộp vào `window.config.extensions` — xem comment ngay trong file.

**Những điều đã xác minh bằng cách đọc code đã minify của chính image này (không có doc/source map chính thức đi kèm):**

- Component panel phải trả về **đúng hình dạng cũ**: `{ defaultContext: [...], menuOptions: [...], components: [{id, component}] }` — KHÔNG phải mảng phẳng kiểu OHIF v3/v4 chính thức (`[{name, iconName, component}]`). Thiếu `defaultContext` làm **crash cả thanh toolbar** (lỗi "undefined is not iterable"), không chỉ panel mới không hiện.
- React/ReactDOM **không được expose ra global** trong image này (`window.React` không tồn tại) — extension phải tự đóng gói React riêng. Hệ quả: component phải viết bằng **class, không dùng hook** (`useState`/`useEffect`...), vì hai bản React khác nhau (của OHIF và của extension) có "dispatcher" nội bộ riêng, gọi hook từ bản React của extension sẽ báo lỗi "Invalid hook call". Class component không bị ảnh hưởng vì `setState`/lifecycle đi qua `this.updater` do chính OHIF gán lúc mount, không phụ thuộc bản React nào.
- Cơ chế nạp (`<script>` + `window.config.extensions`) hoạt động đúng như mô tả trong `index.html`: không cần sửa `index.html` gốc, chỉ cần `app-config.js` (file vốn đã được mount riêng).

**Cập nhật 2026-11-10 — đã lên AI Panel thật (tab "AI", dữ liệu mock):** gói `vr-ris-demo-panel` (tên thư mục giữ nguyên, nội dung đã đổi) giờ chứa AI Panel port từ `ai-panel.html` (bản tham chiếu ở gốc repo, nguồn Figma `oJSeSp3IhgjtJuByPALM9d` trang "AI Panel — OHIF Mockup") — đủ 5 trạng thái, dữ liệu qua `MockAiPanelDataSource` (chọn trạng thái bằng `?aiStatus=`). UI là DOM thuần (`aiPanelCore.js`), **không dùng React hook** — nên không bị lỗi "Invalid hook call" như cách làm panel React thường sẽ gặp khi hai bản React (OHIF và extension) khác nhau. 15 test (`vitest`) phủ render theo status, cộng tắc overlay, thu gọn/mở rộng, phát sự kiện. Overlay DICOM SEG chỉ là **minh hoạ** (2 hình elip, đúng như bản tham chiếu ghi chú), chưa gọi segmentation service thật của OHIF — các ca test hiện chưa có SEG object. Chi tiết đầy đủ: báo cáo trong phiên làm việc tạo ra nó.

**Cập nhật 2026-11-10 (phiên sau) — đã nối kênh OHIF↔RIS bằng `window.postMessage`:** nút "Dùng gợi ý này"/"Sửa trước khi dùng" không còn là stub — gửi `AI_DRAFT_APPLY` (`v:1`, `mode:'use'|'edit'`, `studyInstanceUID`, `fields` theo 5 khoá `technique|findings|diagnosis|conclusion|recommendation`, lấy từ `key` của từng mục nháp trong `aiPanelDataSource.js`, không theo tiêu đề hiển thị) tới `window.opener` (`deploy/ohif-extensions/vr-ris-demo-panel/src/risBridge.js`); "Bỏ qua gợi ý" gửi `AI_DRAFT_DISMISS`. Điều kiện bắt buộc để kênh hoạt động: **(a)** RIS phải mở OHIF bằng `window.open` **không** `noopener`/`noreferrer` (đã sửa ở `Frontend/src/features/studies/api/viewerApi.ts` — khác mọi link khác trong RIS, chỗ này cố ý bỏ hai thuộc tính đó để `window.opener` còn dùng được); **(b)** OHIF phải biết `RIS_ORIGIN` qua `window.VR_RIS_CONFIG.risOrigin` đặt trong `app-config.js` của từng môi trường (đã thêm ở `deploy/docker/ohif-app-config.js` = `http://localhost:8080`; **`deploy/k8s/41-ohif.yaml` CHƯA có** — ConfigMap `ohif-config` ở đó còn dùng schema cũ, **chưa nạp cả chính extension này**, nên kênh này hiện chỉ chạy được qua `docker-compose.full.yml`, không phải k8s). Phía RIS nhận message trong `Frontend/src/features/reports/integration/aiDraftBridge.ts` (gắn trong `ReportModal`): kiểm `event.origin` (suy từ `VITE_OHIF_BASE_URL` có sẵn, không thêm biến mới) và `event.source` (đúng cửa sổ do chính RIS mở, đăng ký ở `ohifWindowRegistry.ts`) trước khi tin bất kỳ nội dung nào; khớp `studyInstanceUID` với ca đang mở trong `ReportModal`; hỏi xác nhận (`window.confirm`) nếu trường đã có nội dung bác sĩ gõ trước khi ghi đè; trả `AI_DRAFT_ACK` (`ok`, `reason` khi `false`). Test mới: `risBridge.test.js` (OHIF, 15 test) + `aiDraftBridge.test.ts` (RIS, 13 test) — phủ cả việc từ chối message sai origin/source/schema. Chi tiết đầy đủ, quyết định cần nhóm duyệt và rủi ro còn lại: báo cáo của phiên làm việc nối kênh này.

### 6.5. [OK] Cổng xem ảnh `/api/xem-anh`

Orthanc, OHIF và dịch vụ AI đều không có đăng nhập. Trình duyệt chỉ tới được chúng qua một nginx (`deploy/docker/viewer-gateway.conf`, service `gateway` trong `docker-compose.full.yml`), nginx này hỏi backend trước mỗi request.

```mermaid
sequenceDiagram
    autonumber
    participant TD as Trình duyệt
    participant CG as Cổng nginx
    participant BE as Backend
    participant KA as OHIF, Orthanc, AI
    TD->>BE: GET /api/v1/studies/{id}/viewer-link (đã đăng nhập)
    BE->>BE: kiểm quyền, ghi audit VIEW_IMAGE
    BE-->>TD: viewer_url + cookie vrris_viewer
    TD->>CG: GET /api/xem-anh/... (kèm cookie)
    CG->>BE: GET /api/v1/viewer-access (cookie + UID lấy từ đường dẫn)
    BE-->>CG: 204 được xem, 401 chưa đăng nhập, 403 ca khác
    CG->>KA: chuyển tiếp nếu 204
    KA-->>TD: ảnh
```

| Điểm | Quy định |
|---|---|
| Cookie `vrris_viewer` | JWT riêng (`token_use = viewer`), `HttpOnly`, `SameSite=Strict`, `Secure` khi chạy https. Hết hạn cùng phiên đăng nhập; xóa khi đăng nhập và đăng xuất. Không dùng gọi API được, và token API cũng không dùng thay cookie được |
| Phạm vi | Chỉ những ca đã bấm "Xem ảnh" (tối đa 20 ca gần nhất), nên ca nào được xem cũng đã có dòng `VIEW_IMAGE` |
| UID được kiểm | Lấy từ đường dẫn đã chuẩn hóa của nginx, không lấy từ tham số hay header của trình duyệt |
| Đường dẫn ảnh | Danh sách cho phép: đúng các dạng WADO-RS, chỉ `GET`/`HEAD`. Tìm kiếm ca, liệt kê, REST của Orthanc đều 404 |
| Lưu bản sao | Ảnh trả về `private, no-store`; service worker của OHIF bị tắt |
| Mã từ ngoài | CSP chặn. `index.html` gốc của OHIF nạp `polyfill.io` (tên miền đã bị chiếm để phát mã độc), cổng gỡ dòng này |
| Tải ảnh lên | Trình duyệt chia thành nhiều đợt không quá 80 MB và 200 file, vì Cloudflare giới hạn 100 MB một request; .zip lớn được giải nén ngay trong trình duyệt |

[LƯU Ý] **Đừng nới luật đường dẫn ảnh thành `(/.*)?`.** Orthanc hiểu `\` là dấu ngăn thư mục còn nginx thì không, nên `…/<ca A>/..%5C<ca B>/series` từng lấy được ảnh của ca B (phát hiện khi thử phá, trước khi đưa lên mạng). Sửa file cổng thì chạy lại `deploy/scripts/kiem-tra-cong-anh.py`.

---

## 7. Mapping DICOM tag ↔ cột RIS — và khóa nối ba chiều

Bảng này là **cạnh DICOM**. Cạnh HL7 (HIS ↔ RIS) ở `02-erd.md` mục 4.9. Hai bảng gặp nhau ở **`accession_number`**.

### 7.1. `patient`

| Cột RIS | DICOM tag | VR | Chiều | Ghi chú |
|---|---|---|---|---|
| `patient.patient_code` | (0010,0020) `PatientID` | LO | RIS → DICOM (qua MWL) | Khóa đối chiếu chính |
| `patient.full_name` | (0010,0010) `PatientName` | PN | RIS → DICOM | [CHƯA CHỐT] quy tắc tách, xem 4.1 |
| `patient.date_of_birth` + `dob_precision` | (0010,0030) `PatientBirthDate` | DA | RIS → DICOM | [CHƯA CHỐT] xem 4.2 — **chỗ sinh lỗi “Tuổi 0”** |
| `patient.gender` | (0010,0040) `PatientSex` | CS | RIS → DICOM | [CHƯA CHỐT] map `U` |
| `patient.social_insurance_no` | [CHƯA CHỐT] không có tag chuẩn tương ứng | — | — | DICOM có `OtherPatientIDsSequence` (0010,1002) nhưng [CHƯA CHỐT] chưa chốt có dùng |

### 7.2. `imaging_order`

| Cột RIS | DICOM tag | VR | Ghi chú |
|---|---|---|---|
| `imaging_order.visit_code` (mã LSVV) | (0038,0010) `AdmissionID` | LO | [CHƯA CHỐT] chưa chốt. Là **mã lần vào viện**, khác `patient_code` — xem `02-erd.md` mục 9 |
| `imaging_order.ordering_doctor_name` | (0008,0090) `ReferringPhysicianName` | PN | Cùng vấn đề PN như 4.1 |
| `imaging_order.clinical_diagnosis` | [CHƯA CHỐT] (0008,1080) `AdmittingDiagnosesDescription` | LO | Chưa chốt có đẩy chẩn đoán ban đầu vào header hay không |
| `imaging_order.patient_class` | [CHƯA CHỐT] không có tag chuẩn rõ ràng | — | Nội trú / ngoại trú là khái niệm HIS, không phải DICOM |

### 7.3. `study`

| Cột RIS | DICOM tag | VR | Chiều | Ghi chú |
|---|---|---|---|---|
| **`study.accession_number`** | **(0008,0050) `AccessionNumber`** | SH | **RIS → DICOM** | **Khóa nối ba chiều** — xem 7.4 |
| **`study.study_instance_uid`** | **(0020,000D) `StudyInstanceUID`** | UI | **DICOM → RIS** | Máy chụp sinh; RIS nhận về (tay trong 8 tuần, H-02 sau này) |
| `study.scheduled_at` | (0040,0002) + (0040,0003) `ScheduledProcedureStepStartDate/Time` | DA + TM | RIS → DICOM | Tách ngày và giờ thành hai tag |
| `study.started_at` | (0008,0020) + (0008,0030) `StudyDate` / `StudyTime` | DA + TM | DICOM → RIS | [CHƯA CHỐT] Thời điểm máy ghi, có thể lệch `started_at` do KTV bấm trong RIS |
| `service_item.modality` | (0008,0060) `Modality` | CS | RIS → DICOM | |
| `service_item.name` | (0032,1060) `RequestedProcedureDescription` | LO | RIS → DICOM | |
| `device.ae_title` | (0040,0001) `ScheduledStationAETitle` | AE | RIS → DICOM | |
| `device.station_name` | (0008,1010) `StationName` | SH | DICOM → RIS | Máy nào **đã** chụp thật, có thể khác máy được xếp |

### 7.4. Khóa nối ba chiều HIS ↔ RIS ↔ PACS

```mermaid
flowchart LR
    HIS["HIS<br/>HL7 OBR-18"]
    RIS["RIS<br/>study.accession_number"]
    PACS["PACS / header DICOM<br/>(0008,0050) AccessionNumber"]

    HIS -- "ORM^O01" --> RIS
    RIS -- "MWL → máy chụp ghi vào header" --> PACS
    RIS -- "ORU^R01 (kết quả)" --> HIS
```

**Cùng một giá trị, ba tên gọi.** Đó là lý do `02-erd.md` 4.3 bắt sinh `accession_number` **ngay khi tạo study**, kể cả khi chưa có ảnh và chưa có HIS: nó là chỗ duy nhất ba hệ thống gặp nhau.

- Chiều HIS → RIS: `accession_number` ↔ HL7 **OBR-18** (`02-erd.md` 4.9).
- Chiều RIS → PACS: `accession_number` ↔ DICOM **(0008,0050)**, qua MWL (mục 4).
- Nhờ đó H-02 khớp được study mới trong PACS về đúng ca chụp trong RIS **mà không cần** `StudyInstanceUID` biết trước.

[LƯU Ý] **Ràng buộc độ dài:** VR của (0008,0050) là **SH — tối đa 16 ký tự**. Quy ước `YYYYMMDD` + 5 chữ số (`02-erd.md` 4.3) ra 13 ký tự → vừa. Nếu đổi quy ước dài hơn 16 ký tự thì **vỡ** ở tầng DICOM.

---

## 8. [CHƯA CHỐT] Khi header DICOM lệch dữ liệu RIS — bên nào thắng

> Liên hệ **README mục 2.5** (known issue lệch dữ liệu) và `04-his-ris-reconciliation.md`. Mục 2.5 đã chốt phải có quy tắc cho cạnh **HIS ↔ RIS**; cạnh **RIS ↔ header DICOM** là **cạnh thứ ba, chưa có quy tắc nào**.

### 8.1. Vì sao lệch được

1. Trước H-01 (tức **trong 8 tuần**), KTV **nhập tay** thông tin vào máy chụp. Sai chính tả, sai ngày sinh, chọn sai bệnh nhân → header sai, RIS đúng.
2. Dữ liệu RIS được sửa **sau** khi đã chụp → RIS đúng, header giữ giá trị cũ.
3. Dùng bộ DICOM công khai đã ẩn danh (TCIA) cho dữ liệu demo: header mang tên/ID của bộ ẩn danh, **gần như chắc chắn không khớp** bệnh nhân giả trong RIS. **Đây là tình huống của chính bản demo tuần 8** (mục 9).

### 8.2. [CHƯA CHỐT] Chưa chốt — ba câu phải trả lời

| Câu | Các hướng | Ghi chú |
|---|---|---|
| **Bên nào thắng?** | (a) **RIS thắng** — RIS là nguồn danh tính, header chỉ là bản sao lúc chụp. (b) **Chặn lại** — không cho mở viewer, bắt người dùng xử lý trước | Đề xuất nghiêng về **(a) RIS thắng + cảnh báo**, cùng hướng với `04-his-ris-reconciliation.md`, nhưng **chưa xác nhận** |
| **Có sửa header trong PACS không?** | (a) Không sửa — PACS là bản ghi gốc, chỉ đọc. (b) Sửa bằng tính năng *modify* của Orthanc | Sửa header làm đổi `SOPInstanceUID` và phá tính bất biến của bản ghi ảnh. Đề xuất **không sửa**, [CHƯA CHỐT] chưa chốt |
| **Ghi `identity_conflict` thế nào?** | `source` hiện là `HIS|MANUAL` (`02-erd.md`) → cần thêm giá trị **`DICOM`**; `field_name` = tên tag; `ris_value` / `his_value` → cột thứ hai đang tên `his_value` nhưng giá trị là của header DICOM | [CHƯA CHỐT] **Thêm `DICOM` vào `source` là thay đổi schema** → cần migration mới (V8+) và xác nhận của nhóm. Chưa làm trong bản v0.1 này |

**Việc so sánh tự động chỉ thực hiện được khi có H-02** (lúc RIS đọc được header qua QIDO-RS). Trong 8 tuần: không có cơ chế nào tự phát hiện lệch ở cạnh này — **ghi vào nợ kỹ thuật tuần 8**.

---

## 9. Dữ liệu mẫu

| Quy tắc | Chi tiết |
|---|---|
| **Chỉ dùng bộ DICOM công khai đã ẩn danh** | **TCIA** (The Cancer Imaging Archive) hoặc tương đương. Nguyên tắc bất biến README mục 0; `01-scope.md` R-03, G-03 |
| Modality | **CR + CT** (đề xuất `01-scope.md` mục 8 câu 9 — [CHƯA CHỐT] chưa được nhóm xác nhận) |
| Vì sao hai loại này | **CR** (X-quang ngực): một ảnh, nhẹ, mở nhanh trong OHIF → dùng để kiểm chứng đường ảnh chạy được. **CT**: series nhiều lát → chứng minh viewer xử lý được study lớn, cuộn lát, và PACS chịu được dung lượng |
| Số lượng | 1–2 study (IN-19) |
| Khi nào tải | **Tuần 4–5**, không để đến tuần 7 — README 7.4 ghi rõ rủi ro “ảnh DICOM mẫu không tương thích Orthanc/OHIF”, cách giảm là thử mở 1 study ngay tuần 4–5 |

[LƯU Ý] **Header của bộ TCIA không khớp bệnh nhân giả trong RIS.** `PatientID` và `PatientName` trong ảnh là của bộ ẩn danh (ví dụ dạng `LIDC-IDRI-0001`), còn RIS có bệnh nhân giả riêng. Hệ quả trực tiếp: **khi demo, tên hiển thị trên ảnh trong OHIF sẽ khác tên trong worklist RIS.**

[CHƯA CHỐT] **Chưa chốt cách xử lý khi demo:**

| Hướng | Đánh giá |
|---|---|
| (a) Để lệch và **giải thích trong báo cáo** là hệ quả của việc không có MWL | Trung thực nhất, không sửa gì. Nhưng người chấm điểm thấy hai tên khác nhau trên màn hình |
| (b) Đặt tên bệnh nhân giả trong seed data **trùng với header** TCIA | Khớp màn hình, nhưng biến ID của bộ ẩn danh thành “mã bệnh nhân” trong RIS — cần kiểm tra lại có vi phạm nguyên tắc dữ liệu hay không (TCIA đã ẩn danh nên **không** phải dữ liệu thật, nhưng vẫn là mã của bộ dữ liệu người khác) |
| (c) Sửa header ảnh mẫu cho khớp RIS | Vướng câu “có sửa header không” ở mục 8.2 |

Dù chọn hướng nào, đây là **minh hoạ sống của README 2.7**: tên trên ảnh đến từ header DICOM, không đến từ bản ghi RIS mà viewer đang mở.

### 9.1. [OK] Ca test tay đã chạy (2026-11-08/09) — không phải TCIA

Khác với mục 9 ở trên (vẫn [CHƯA CHỐT] chưa tải TCIA chính thức), có **2 ca test thủ công** đã chạy thật để tự kiểm luồng "Xem ảnh" đầu-cuối (RIS worklist → OHIF → ảnh thật), phục vụ việc tự test, không phải dữ liệu demo chính thức của đồ án:

| Gì | Chi tiết |
|---|---|
| Nguồn ảnh | Bộ nghiên cứu công khai **TopCoW** (MRA sọ não, định dạng `.nii`/NIfTI), lấy từ `dataTesting/` |
| Chuyển đổi | NIfTI → DICOM bằng `nibabel` + `pydicom` (script tạm, không nằm trong repo) — **không dùng** file mask phân đoạn kèm theo (`topcow_mr_027.nii`), chỉ dùng ảnh gốc (`topcow_mr_027_0000.nii`) |
| Bệnh nhân giả | `Nguyễn Thị Ngọc Ánh` (BN2608650, `study_instance_uid` kết thúc `...10000007`) và `Trần Minh Khang` (BN2608680, `...10000008`) — cùng một ảnh nguồn, hai UID khác nhau |
| Seed | `Frontend/src/shared/api/mock/seed.ts` — thêm `PATIENTS`/`IMAGING_ORDERS`/`STUDIES` id 9–11, trạng thái `UNREAD` |
| Nạp vào Orthanc | `storescu`/`dcmsend` thủ công từ các file DICOM đã sinh, vào `vr-ris-full-orthanc-1` |

**Hai lỗi đã gặp và sửa khi test ca này — ghi lại để không lặp lại:**

1. **URL sai định dạng** (`?StudyInstanceUIDs=` thay vì `/viewer/<uid>`) — xem mục 6.1. Đây là nguyên nhân gốc của lỗi "No URL was specified" gặp lần đầu.
2. **CORS** — xem mục 6.1.1. Từ 2026-12-26 không còn vấn đề này vì mọi thứ cùng origin.

[LƯU Ý] Đây **không phải** câu trả lời cho [CHƯA CHỐT] ở mục 9 (modality/nguồn dữ liệu demo chính thức của đồ án vẫn chưa chốt — CR+CT từ TCIA là đề xuất chưa xác nhận). Ca Linh/Khánh chỉ để tự kiểm tra kỹ thuật, dùng seed `mock` mode, **không có trong migration DB** (`database/migrations/`) — nếu cần ở chế độ `live` phải seed thêm riêng.

---

## 10. Câu hỏi còn mở

Tổng hợp mọi [CHƯA CHỐT] ở trên. Không có ô nào được nhóm xác nhận.

| # | Câu hỏi | Mục | Chặn việc gì |
|---|---|---|---|
| P-01 | AE Title và port cho Orthanc, RIS, hai máy giả lập | 3.1 | Dựng Orthanc (IN-19, tuần 7) |
| P-02 | Có bật xác thực Orthanc + whitelist AE Title, hay để mở trong cụm | 3.1, 6.3 | Cấu hình Orthanc |
| P-03 | Quy tắc tách `PatientName` (PN) — dùng chung cho cả HL7 PID-5 | 4.1 | Đặc tả HL7 + MWL; test case lệch họ tên (README 2.5) |
| P-04 | Ghi ngày sinh vào (0010,0030) thế nào khi `dob_precision = 'YEAR'` | 4.2, 7.1 | **Nghiệm thu bước 10** (`01-scope.md` mục 6): không ca nào ra “Tuổi 0” |
| P-05 | Map `gender = 'U'` sang `PatientSex` thành `O` hay rỗng | 4.1, 7.1 | MWL |
| P-06 | Danh sách đầy đủ tag trong `ScheduledProcedureStepSequence` | 4 | H-01 |
| P-07 | Nhập `study_instance_uid` ở đâu trên giao diện trong 8 tuần | 2.1 | IN-03 / IN-04 (tuần 4) |
| P-08 | [OK] **Đã kiểm chứng 2026-11-09**: Đường dẫn và tên tham số deep-link của bản OHIF thực dùng | 6.1 | IN-23 (tuần 6–7) |
| P-09 | [OK] **Đã cài 2026-12-26** cho Docker Compose và `mri.dtree.dev`: cổng kiểm đăng nhập theo từng ca (mục 6.5). Overlay k8s chưa có. Cách chặn truy cập OHIF | 6.3, 6.5 | IN-19 điểm 3; điểm bảo mật trong báo cáo |
| P-10 | Nút “Xem ảnh” khi chưa có ảnh: ẩn hay disable | 6.2 | Figma (README 6E), IN-23 |
| P-11 | Khi header DICOM lệch RIS: bên nào thắng, có sửa header không | 8.2 | Quy tắc đối chiếu (README 2.5) ở cạnh thứ ba |
| P-12 | Thêm `DICOM` vào `identity_conflict.source` — **cần migration V8+** | 8.2 | Schema; phải xác nhận trước khi viết migration |
| P-13 | Có lưu Orthanc ID nội bộ vào RIS không | 5.4 | ERD (đề xuất: không) |
| P-14 | Demo xử lý thế nào khi tên trong header TCIA khác tên trong RIS | 9 | Kịch bản demo tuần 8 |
| P-15 | Có đẩy `visit_code` vào `AdmissionID` (0038,0010) và chẩn đoán ban đầu vào header không | 7.2 | MWL |
| P-16 | Modality demo cuối cùng (đề xuất CR + CT) | 3.1, 9 | Tải bộ DICOM mẫu, tuần 4–5 |
| P-17 | Orthanc báo study mới bằng webhook (Lua) hay RIS poll QIDO-RS | 2.2 | H-02 (ngoài 8 tuần) |
| P-18 | Khi tag định danh trong file tải lên lệch ca chụp: trả 422 `STUDY_UID_MISMATCH` hay ghi `identity_conflict` — **đã chọn ghi `identity_conflict`** (người dùng, 2026-12-12), chờ nhóm xác nhận | 5.3 | Backend `POST /studies/{id}/images` |
| P-19 | Backend đẩy sang Orthanc bằng REST `POST /instances` hay STOW-RS; giới hạn dung lượng một lần tải — **đã cài REST `POST /instances`, 1 GB/file, 2 GB/lần** (2026-12-12), chờ nhóm xác nhận | 5.3 | Backend `POST /studies/{id}/images`, cấu hình nginx |

**Hai câu phải chốt sớm nhất:** **P-04** (chặn nghiệm thu, và sai thì không sửa được sau khi header vào PACS) và **P-01** (chặn tuần 7).
