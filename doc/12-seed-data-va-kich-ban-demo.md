# VR-RIS PACS — Seed data và kịch bản demo

Tài liệu con của `README.md`, mục 6D + 6F ([T4] Dữ liệu giả theo test case + kịch bản demo 10 bước). Trả lời: test case nào cần dữ liệu gì, dữ liệu đó đã có hay cần thêm, và kịch bản demo tuần 8 chạy theo đúng thứ tự nào với dữ liệu nào.

| | |
|---|---|
| **Phiên bản** | 0.1 — NHÁP, chờ nhóm xác nhận |
| **Ngày** | 2026-11-05 |
| **Tác giả** | Agent 2 ("Vận hành"), cùng phiên với `doc/14-devops-trien-khai.md` |
| **Tài liệu liên quan** | `01-scope.md` mục 6 (kịch bản nghiệm thu — **nguồn của luồng chính**, không chép lại) · `03-state-machine.md` (mã T1–T10, SM-01…SM-20 — **nguồn của test case chuyển trạng thái**) · `04-his-ris-reconciliation.md` (RC-01…RC-19 — **nguồn của test case đối chiếu HIS/RIS**) · `05-luong-ngoai-le.md` (4 luồng ngoại lệ) · `06-rbac-matrix.md` (RBAC-01…RBAC-14 — **nguồn của test case phân quyền**) · `07-pacs-dicom.md` mục 7, 9 (tag DICOM, bộ ảnh mẫu) · `08-hl7-message-spec.md` mục 9 (schema JSON `JsonFileHisGateway` — **nguồn của schema his-mock**) · `02-erd.md` (tên bảng/cột) |

> **Quy tắc tránh nhân bản:** tài liệu này **không viết lại** SM-xx, RC-xx, RBAC-xx — chỉ tham chiếu và, khi cần, nói rõ **dữ liệu nào trong seed** để chạy được test case đó. Mục 3.1 là lớp "demo/tích hợp" mới, không phải lớp "đơn vị/cơ chế" đã có ở ba file trên.

---

## 1. Tình trạng trước khi viết tài liệu này

`database/migrations/V7__seed_demo_data.sql` **đã có từ 2026-10-31** — không phải viết từ đầu. V7 đã seed:

- 8 khoa/nhóm, 4 máy, 6 dịch vụ (V1 gốc, không phải V7, nhưng là dữ liệu tham chiếu cho seed).
- 5 vai trò, 5 tài khoản demo (mật khẩu `123456`).
- **8 bệnh nhân giả** (`BN2608436`…`BN2608618`), cố ý đủ 4 trường hợp `dob_precision` (`DAY`/`MONTH`/`YEAR`/ngày sinh `NULL`).
- 8 chỉ định, **9 ca chụp** phủ **6/6 trạng thái chính** (`SCHEDULED`/`UNREAD`/`READING`/`READ`/`APPROVING`/`APPROVED`) kèm đủ `study_status_history`.
- 4 báo cáo (các mức `DRAFT`/`FINAL`/`APPROVED`).
- **1 `identity_conflict`** tái hiện đúng known issue README mục 2.5 (năm sinh RIS `1958` vs HIS `1952`, bệnh nhân `BN2608473`).
- 2 `clinical_snapshot` (tab 1, 2 có dữ liệu; tab 3–5 vẫn trống theo đúng `01-scope.md` mục 3.3).

**Những gì V7 CHƯA có, mà test case ở mục 3 cần** — đây là lý do có `V8__rbac_and_demo_extras.sql` (mới, mục 3.2):

1. Không có cách thử "người duyệt ≠ người đọc" hay khóa mềm giữa hai bác sĩ cùng vai trò — chỉ có 1 tài khoản `RADIOLOGIST`, 1 tài khoản `APPROVER` (`doc/06-rbac-matrix.md` mục 7 đã ghi rõ thiếu này).
2. Không có chỉ định nào có `ordering_doctor_name` khớp đúng `full_name` của tài khoản `CLINICIAN` nào — đề xuất row-level D34 không có dữ liệu để thử.
3. Không có `imaging_order.his_order_id` nào được điền — không thử được `JsonFileHisGateway.findOrder()` (interface tồn tại từ trước, bản thân file JSON mẫu **cũng chưa tồn tại trước tài liệu này** — xem mục 3.2).
4. Không có ca `CANCELLED` — trạng thái này còn [CHƯA CHỐT] ở `02-erd.md` mục 9 nhưng `03-state-machine.md` đã đặc tả T10, nên cần ít nhất một dữ liệu minh họa.

---

## 2. Tóm tắt những gì tài liệu này tạo mới

| Việc | File | Đã chạy thử? |
|---|---|---|
| Migration bổ sung (4 việc ở mục 1) | `database/migrations/V8__rbac_and_demo_extras.sql` | [OK] Chạy thật qua `docker compose run --rm flyway migrate` trên MySQL 8.4 — xem log ở mục 3.2.4 |
| Mở rộng `HisGateway.HisOrderSnapshot` (3 → 17 field, theo đề xuất `08-hl7-message-spec.md` mục 8.3) | `Backend/src/main/java/com/vrris/pacs/integration/HisGateway.java` | [OK] `mvn verify` xanh (35/35 test) sau khi sửa |
| `JsonFileHisGateway` đọc file JSON thật (trước đây luôn trả rỗng) | `Backend/src/main/java/com/vrris/pacs/integration/impl/JsonFileHisGateway.java` | [OK] Log khởi động xác nhận "nạp 7 bản ghi giả lập" |
| File JSON giả lập HIS (7 bản ghi, đúng schema + đường dẫn `08-hl7-message-spec.md` mục 9) | `Backend/src/main/resources/his-mock/his-orders.json` | [OK] Đọc thành công lúc khởi động backend (local và trong Docker) |
| 22 test case demo/tích hợp | Mục 3.1 tài liệu này | Chưa có code test tự động — đây là bảng đặc tả, chưa viết JUnit/Playwright |
| Bộ tiêu chí chọn ảnh DICOM (chưa tải được bộ thật) | Mục 3.3 | [CHƯA CHỐT] Chưa chọn bộ cụ thể |
| Kịch bản demo 10 bước | Mục 4 | Chưa diễn tập trên cụm k8s thật (Docker Desktop Kubernetes chưa bật trên máy viết tài liệu — xem `doc/14-devops-trien-khai.md` mục 8.1) |

---

## 3. Test case

### 3.1. Bảng test case

Cột **Nguồn**: trỏ đúng mục đã đặc tả cơ chế (không lặp lại cơ chế đó). Cột **Thuộc IN**: mã `IN-xx` ở `01-scope.md`. Dữ liệu dùng là dữ liệu giả trong `V7`/`V8` trừ khi ghi "nhập tay lúc demo".

| ID | Mục tiêu | Nguồn | Dữ liệu cần có | Kết quả mong đợi | Thuộc IN |
|---|---|---|---|---|---|
| TC-01 | Đăng nhập đủ 7 tài khoản demo (5 vai trò gốc + 2 tài khoản thứ hai) | `01-scope.md` mục 6 bước 2; `06-rbac-matrix.md` mục 2, 7 | `app_user` 7 dòng (V7 + V8): `admin`, `bslamsang`, `ktv`, `bscdha`, `bscdha2`, `bsduyet`, `bsduyet2`, mật khẩu `123456` | Đăng nhập thành công, đúng vai trò hiển thị | IN-13 |
| TC-02 | Tạo bệnh nhân + chỉ định + ca chụp mới (KTV) | `01-scope.md` mục 6 bước 3 | Nhập tay lúc demo — không dùng seed, để chứng minh form thật hoạt động | Ca mới ở tab **Chờ**, trạng thái `SCHEDULED`, có `accession_number` tự sinh | IN-01, IN-02, IN-03 |
| TC-03 | Đẩy ảnh DICOM mẫu vào Orthanc, cập nhật tay `study_instance_uid` + chuyển `SCHEDULED → UNREAD` (T2) | `01-scope.md` mục 6 bước 4; `07-pacs-dicom.md` mục 2.1, 5.1 | Ca tạo ở TC-02 + bộ ảnh DICOM mẫu (mục 3.3, **chưa có**) | `storescu` chạy không lỗi; ca chuyển `UNREAD`; nút "Xem ảnh" xuất hiện | IN-19 (tuần 7) |
| TC-04 | Bác sĩ CĐHA mở ca để đọc (T3), OHIF mở đúng study qua deep-link | `01-scope.md` mục 6 bước 5; `07-pacs-dicom.md` mục 6.1; `03-state-machine.md` SM-01 bước đầu | Ca từ TC-03, `bscdha` | Trạng thái `READING`; OHIF mở đúng `study_instance_uid`; `audit_log` có `VIEW_IMAGE` | IN-23 |
| TC-05 | Viết và lưu báo cáo, chốt `READING → READ` (T5) | `01-scope.md` mục 6 bước 6; SM-01 | Ca từ TC-04 | Trạng thái `READ`; `report.status = FINAL` | IN-10 |
| TC-06 | Bác sĩ duyệt mở ca (T6) rồi duyệt (T7), ca tự sang tab **Duyệt xong** | `01-scope.md` mục 6 bước 7; SM-01 | Ca từ TC-05, `bsduyet` | Trạng thái `APPROVED`; `report.status = APPROVED` | IN-06, IN-07 |
| TC-07 | Admin xem audit log, thấy đủ 6 bước TC-02…TC-06 kèm người & thời điểm | `01-scope.md` mục 6 bước 8; `02-erd.md` mục 4.8, 4.11; `09-bao-mat-toan-ven-du-lieu.md` mục 2 | `audit_log` ghi trong lúc demo (không phải seed tĩnh) | Đủ dòng `CREATE`/`STATUS_CHANGE`×5/`VIEW_IMAGE`, đúng `actor_username` | IN-15 |
| TC-08 | Hiển thị một ca lệch dữ liệu HIS ↔ RIS đã tồn tại sẵn (năm sinh) | `01-scope.md` mục 6 bước 9; `04-his-ris-reconciliation.md` RC-02 | `identity_conflict` id tương ứng `patient_id=2` (`BN2608473`) từ V7 | Thấy dòng `PENDING`, `field_name=date_of_birth`, `ris_value=1958`≠`his_value=1952` | IN-05 |
| TC-09 | Tuổi hiển thị đúng cho mọi độ chính xác ngày sinh, không có ca "Tuổi 0" | `01-scope.md` mục 6 bước 10; `02-erd.md` mục 4.1, 4.2 | `BN2608436` (DAY), `BN2608484` (MONTH), `BN2608473`/`BN2608618` (YEAR), `BN2608553` (NULL) | `BN2608436` tuổi chính xác; `BN2608484`/`BN2608473`/`BN2608618` tuổi **xấp xỉ** (`~`); `BN2608553` hiển thị "—", **không bao giờ "0"** | README mục 2.5 |
| TC-10 | Luồng chính đủ 6 bước cho một ca **đã xong từ trước** (không demo sống, dùng để đối chiếu dữ liệu) | `03-state-machine.md` SM-01 | `study.id=1` (V7, đã `APPROVED`) | 6 dòng `study_status_history`, khớp người thực hiện (`performed_by`=KTV, `reading_user`=bscdha, `approving_user`=bsduyet) | IN-06 |
| TC-11 | Chụp lại: bỏ dở ca đang đọc (T4 `READING → UNREAD`), mở lại sau | `05-luong-ngoai-le.md` mục 1 | `study.id=4` (V7, đang `READING`) | Trạng thái về `UNREAD`; `reading_user_id` về `NULL`; báo cáo nháp (nếu có) giữ nguyên | — |
| TC-12 | Hủy chỉ định chưa có ảnh (T10) | `05-luong-ngoai-le.md` mục 2; `03-state-machine.md` T10 | Một trong `study.id ∈ {7, 8, 9}` (V7, `SCHEDULED`, `study_instance_uid IS NULL`) — **hoặc** đối chiếu với `study.id=10` (V8) đã `CANCELLED` sẵn nếu không muốn thực hiện sống | Trạng thái `CANCELLED`; bắt buộc `reason` | — |
| TC-13 | Sai thông tin bệnh nhân: xử lý một `identity_conflict` (`KEEP_RIS`/`TAKE_HIS`/`MANUAL_EDIT`) | `05-luong-ngoai-le.md` mục 3; `04-his-ris-reconciliation.md` RC-01, RC-12 | `identity_conflict` cho `patient_id=3` (`BN2608484`, lệch họ tên, V8) hoặc `patient_id=7` (`BN2608587`, lệch giới tính, V8) | Một trong ba lựa chọn cập nhật đúng `resolution`, ghi `audit_log` | — |
| TC-14 | Mất kết nối HIS khi trả kết quả — **[HOÃN] H-03, chỉ mô tả hành vi mong đợi, không chạy được trong 8 tuần** | `05-luong-ngoai-le.md` mục 4 | Không áp dụng (chưa có Mock HIS thật) | Không có kết quả để kiểm — ghi vào báo cáo đồ án như giới hạn đã biết | H-03 |
| TC-15 | Ca chưa có `study_instance_uid` → nút "Xem ảnh" ẩn/disable, không mở viewer rỗng | `01-scope.md` IN-23; `07-pacs-dicom.md` mục 6.2 (P-10) | `study.id ∈ {7, 8, 9}` (V7, `SCHEDULED`) | Nút ẩn hoặc disable ([CHƯA CHỐT] P-10 chưa chốt cái nào) | IN-23 |
| TC-16 | Mỗi trạng thái (kể cả `CANCELLED` đề xuất) xuất hiện ít nhất một lần trong worklist, bộ đếm theo nhóm đúng | README mục 3.1, 3.2; `02-erd.md` mục 9 | `study.id=7,8,9` (`SCHEDULED`), `5` (`UNREAD`), `6` (`UNREAD`), `4` (`READING`), `2` (`READ`), `3` (`APPROVING`), `1` (`APPROVED`), `10` (`CANCELLED`, V8) | Đếm đúng 7 nhóm trạng thái (nếu Frontend đã thêm `CANCELLED` — hiện **chưa** có trong `Frontend/src/shared/lib/types.ts`, ghi nợ kỹ thuật) | IN-07, IN-09, IN-12 |
| TC-17 | Lọc theo Modality (CT/MR/CR/US) | README mục 3.2; `01-scope.md` IN-12 | 4 máy, 6 dịch vụ (V1) trải đều 4 modality trong seed `study` | Mỗi modality lọc ra đúng số ca tương ứng | IN-12 |
| TC-18 | Lọc theo khoảng thời gian (Hôm nay/Hôm qua/−3/−7/−30/tùy chọn) | README mục 3.2; `01-scope.md` IN-12 | Mọi `study.scheduled_at` trong seed | [LƯU Ý] **Rủi ro đã biết** (mục 6) — xem cảnh báo dưới | IN-12 |
| TC-19 | Lọc theo loại bệnh nhân (Nội trú/Ngoại trú) | README mục 3.2; IN-12 | `imaging_order.patient_class` seed có cả `INPATIENT` (đơn 2, 3) và `OUTPATIENT` (còn lại) | Lọc đúng theo từng loại | IN-12 |
| TC-20 | (Dữ liệu sẵn sàng, **chưa có code chạy**) `CLINICIAN` chỉ thấy chỉ định do mình chỉ định — đề xuất D34 | `06-rbac-matrix.md` mục 5, 7 | `imaging_order.id=4` có `ordering_doctor_name = 'BS. Lâm Sàng (demo)'` khớp `app_user.full_name` của `bslamsang` (V8) | [CHƯA CHỐT] Chưa kiểm được — backend chưa lọc theo quy tắc này. Dữ liệu đã đúng, chờ code | — |
| TC-21 | `JsonFileHisGateway.findOrder()` trả đúng snapshot cho 7 trường hợp đối chiếu khác nhau | `08-hl7-message-spec.md` mục 9; `04-his-ris-reconciliation.md` RC-01, RC-02, RC-03/RC-07, RC-12 | `his-mock/his-orders.json` (mục 3.2.3) | Khớp hoàn toàn (`HISO...0007`, `...0014`); lệch ngày sinh (`...0008`); lệch họ tên (`...0011`); lệch giới tính (`...0013`); bệnh nhân mới (`...0009`); trùng BHXH khác người (`...0012`) | — |
| TC-22 | (Dữ liệu sẵn sàng, **chưa có code chạy**) Khóa mềm + người duyệt ≠ người đọc, dùng tài khoản thứ hai | `06-rbac-matrix.md` mục 7, RBAC-09/10 | `bscdha2` (`RADIOLOGIST`), `bsduyet2` (`APPROVER`) từ V8 | [CHƯA CHỐT] Chưa kiểm được — backend chưa có khóa mềm/kiểm tra người duyệt≠người đọc. Tài khoản đã sẵn sàng | — |

### 3.2. Seed data — mô tả

#### 3.2.1. Bảng dữ liệu (trạng thái sau V13, 2026-12-05)

[LƯU Ý] `V13__reseed_vietnamese_demo_data.sql` **xóa và nạp lại toàn bộ** dữ liệu nghiệp vụ mà V7, V8, V12 từng seed — người dùng yêu cầu dữ liệu "nghe thật hơn" (tên người, số điện thoại, ngày sinh, hồ sơ bệnh án, kết quả lâm sàng). V7/V8/V12 vẫn giữ nguyên (không sửa migration đã vào main); chạy tuần tự thì V13 ghi đè kết quả của chúng. Họ tên, số điện thoại, số BHXH và mã bệnh nhân (`BN26…`) đều là dữ liệu hư cấu, sinh ngẫu nhiên theo đúng định dạng — nguyên tắc "không dùng dữ liệu bệnh nhân thật" vẫn giữ nguyên. Vai trò kịch bản của 10 bệnh nhân đầu (id 1-10) và ca chụp 1-12 **được giữ nguyên** nên các test case bên dưới vẫn đúng, chỉ đổi danh tính.

| Bảng | Sau V13 | TC liên quan |
|---|---|---|
| `department`, `service_item`, `device`, `room`, `bed` | Không đổi (V1, V11, V12) | TC-17 |
| `role`, `app_user`, `user_role` | Không đổi: 5 vai trò, **7 tài khoản** (`admin`, `bslamsang`, `ktv`, `bscdha`, `bscdha2`, `bsduyet`, `bsduyet2`), mật khẩu `123456` | TC-01, TC-20, TC-22 |
| `patient` | **33 bệnh nhân** (`BN2608436`…`BN2609216`), đủ 4 trường hợp `dob_precision`: id 1 đủ ngày, id 2 chỉ năm, id 3 chỉ tháng, id 5 không có ngày sinh (cùng vai trò như trước). Hai bệnh nhân HIS trong TC-21 (`BN2609124`, `BN2609135`) **không** có dòng `patient` — đúng bản chất "chưa có trong RIS" | TC-09, TC-21 |
| `imaging_order` | 33 chỉ định (id = id bệnh nhân, riêng id 5 thuộc bệnh nhân 8 và id 6 thuộc bệnh nhân 5 như cũ); **`ordering_doctor_name`** của đơn `id=4` vẫn khớp `bslamsang` (D34); **`his_order_id`** điền cho 5 đơn (`id=1,2,3,7,8`); 10 chỉ định nội trú (id 2, 3, 12, 15, 19, 21, 24, 31, 32, 33) | TC-20, TC-21 |
| `study` | **36 ca**, đủ 7 trạng thái: `APPROVED` 10, `UNREAD` 7, `SCHEDULED` 8, `READ` 3, `APPROVING` 3, `READING` 3, `CANCELLED` 2 (id 12 và 25). Ca 10, 11 giữ nguyên `accession_number` + `study_instance_uid` trỏ tới ảnh DICOM thật trong Orthanc cục bộ | TC-12, TC-16 |
| `study_status_history` | 122 dòng, đủ chuỗi chuyển trạng thái cho mọi ca | TC-12 |
| `report` | 19 báo cáo: `DRAFT` 3 (một bản `AI_DRAFT`), `FINAL` 6, `APPROVED` 10; nội dung kỹ thuật / mô tả / kết luận theo từng dịch vụ (CT sọ não, X-quang ngực, MRI, siêu âm…) | TC-05, TC-10 |
| `identity_conflict` | 3 dòng `PENDING`: bệnh nhân 2 lệch ngày sinh, bệnh nhân 3 lệch họ tên, bệnh nhân 7 lệch giới tính | TC-08, TC-13 |
| `clinical_snapshot` | **33 dòng** (mọi chỉ định): tab Tổng quan (lý do khám, bệnh sử, tiền sử, dị ứng, sinh hiệu, khám lâm sàng, chẩn đoán, hướng xử trí), tab Xét nghiệm (kèm giá trị và đánh giá), tab Đơn thuốc; tab Phẫu thuật vẫn "chờ HIS" | IN-11 |
| `bed_assignment` | 10 bệnh nhân nội trú đang nằm: `201.3`, `202.1`, `202.3`, `204.4`, `301.3`, `302.3`, `101.4`, và 3 giường thêm ngày 2026-12-05 — `204.2` (id 31), `102.2` (id 32), `302.1` (id 33); các giường này được chọn vì không test nào dùng | IN-26 |

[LƯU Ý] **`V14__seed_more_patients.sql` (2026-12-11) thêm 50 bệnh nhân** (id 34–83, `BN2609275`…`BN2610651`) vào bảng `patient`, đủ thông tin, **chỉ** bảng `patient`: chưa có chỉ định/ca chụp nên **chưa hiện ở worklist**, các bảng còn lại không đổi. Tổng `patient` sau V14 là **83**; mọi con số khác ở bảng trên không đổi. Xem mục 3.2.5.

[LƯU Ý] **`V16__seed_exam_history.sql` (2026-12-12) thêm lịch sử khám cũ cho 10 bệnh nhân đang có trên worklist** (xem mục 3.2.6): +21 chỉ định (id 34–54), +23 ca chụp APPROVED (id 37–59), +23 báo cáo, +138 dòng lịch sử trạng thái, +21 snapshot lâm sàng. Sau V16: `imaging_order` **54**, `study` **59**, `report` **42**, `study_status_history` **260**, `clinical_snapshot` **54**. Các con số ở bảng trên (trạng thái sau V13) không đổi; worklist hiện **cả** các ca cũ này ở trạng thái `APPROVED`.

[LƯU Ý] **`V17__seed_worklist_for_new_patients.sql` (2026-12-12) cho 50 bệnh nhân V14 mỗi người một chỉ định + ca chụp** (mục 3.2.7), nên từ đây **cả 83 bệnh nhân đều có mặt ở worklist**. Sau V17: `imaging_order` **104**, `study` **109** (APPROVED 45, SCHEDULED 20, UNREAD 15, READING 9, READ 8, APPROVING 8, CANCELLED 4), `report` **70**, `study_status_history` **427**, `clinical_snapshot` **104**. Câu "chưa hiện ở worklist" ở đoạn V14 ngay trên **không còn đúng** sau V17.

Tổng sau V13 (chưa tính V14): **7 tài khoản**, **33 bệnh nhân RIS** (+2 "bệnh nhân HIS" chỉ tồn tại trong `his-orders.json`, chưa vào RIS), **33 chỉ định**, **36 ca chụp** (7 trạng thái), **3 `identity_conflict`**.

Ba nơi chứa cùng bộ dữ liệu này và phải khớp nhau: `database/migrations/V13__reseed_vietnamese_demo_data.sql`, `Frontend/src/shared/api/mock/seed.ts` (chế độ mock) và `Backend/src/main/resources/his-mock/his-orders.json` (phía HIS).

#### 3.2.2. Về tiền tố mã bệnh nhân (lịch sử, trước V13)

Đã hỏi lại cách đặt mã trong lúc làm — **nhóm không yêu cầu tiền tố riêng** (khác với giả định ban đầu của người giao việc). Mã bệnh nhân mới (`BN2609124`, `BN2609135` — chỉ xuất hiện trong `his-orders.json`, không trong `patient`) tiếp tục đúng dãy số đã có ở V7 (`BN2608436`…`BN2608618`), không đặt tiền tố khác.

#### 3.2.3. File JSON cho `JsonFileHisGateway`

`Backend/src/main/resources/his-mock/his-orders.json` — đúng đường dẫn và schema đề xuất ở `08-hl7-message-spec.md` mục 9 (17 field, theo đề xuất mục 8.3 của file đó — đã áp dụng vào code, xem mục 2). **7 bản ghi**, 3 bản ghi đầu do Agent 1 đặc tả sẵn trong `08-…`, 4 bản ghi sau do tài liệu này thêm để phủ các trường hợp đối chiếu còn thiếu:

| `hisOrderId` | `patientCode` | Trường hợp minh họa | Khớp `imaging_order.his_order_id` |
|---|---|---|---|
| `HISO2026110500007` | `BN2608436` | Khớp hoàn toàn | `id=1` |
| `HISO2026110500008` | `BN2608473` | Lệch ngày sinh (`1952` HIS vs `1958` RIS) — **chính known issue README 2.5** | `id=2` |
| `HISO2026110500009` | `BN2609124` | Bệnh nhân mới (case B, `04-…` mục 1.1) — không có trong `patient` | *(không gắn — đúng bản chất)* |
| `HISO2026110500011` | `BN2608484` | Lệch họ tên (kiểu RC-01) | `id=3` |
| `HISO2026110500012` | `BN2609135` | Trùng BHXH với `BN2608516` nhưng là người khác (case C, kiểu RC-07) | *(không gắn — đúng bản chất)* |
| `HISO2026110500013` | `BN2608587` | Lệch giới tính (kiểu RC-12) | `id=8` |
| `HISO2026110500014` | `BN2608575` | Khớp hoàn toàn (ca thứ hai, dịch vụ khác) | `id=7` |

[LƯU Ý] **Giới hạn đã biết:** `HisOrderSnapshot` không có `his_patient_id` (field dùng để phát hiện case D ở `04-his-ris-reconciliation.md` mục 1.1 — "trùng mã khác người") — không dựng được test case cho trường hợp đó qua gateway này. Cũng không dựng được RC-16/RC-17 (nhận lại message trùng `ORC-2`) vì gateway là tra cứu điểm (`findOrder(id)`), không phải luồng nhận message — các RC-xx thuộc nhóm "sau khi đã khớp khóa" (RC-09…RC-11, RC-13…RC-15, RC-19) cũng không cần đi qua gateway, chỉ cần dữ liệu `patient`/`identity_conflict` đã có.

[LƯU Ý] **Thay đổi kỹ thuật kèm theo (đã làm, không chỉ tài liệu):** `JsonFileHisGateway` trước đây luôn trả `Optional.empty()` (chưa đọc file nào). Đã sửa để đọc thật `his-orders.json` bằng một `ObjectMapper` **riêng** (có đăng ký `JavaTimeModule` cho `LocalDate`/`LocalDateTime`), không dùng `ObjectMapper` mặc định của Spring — vì bean đó cấu hình `property-naming-strategy: SNAKE_CASE` cho JSON của OpenAPI (`application.yml`), còn `his-orders.json` dùng camelCase đúng như ví dụ ở `08-…` mục 9.2. Dùng chung sẽ đọc ra toàn `null`. Đã log xác nhận "nạp 7 bản ghi" lúc khởi động (local và trong Docker image).

#### 3.2.4. Chạy thử migration

```text
$ cd database && docker compose run --rm flyway info
...
| Versioned | 8       | rbac and demo extras | SQL  |                     | Pending | No       |

$ docker compose run --rm flyway migrate
...
Migrating schema `vr_ris` to version "8 - rbac and demo extras"
Successfully applied 1 migration to schema `vr_ris`, now at version v8
```

[OK] **Đã chạy thật** trên MySQL 8.4 (container `vr-ris-mysql` đang dùng cho vòng dev) trong phiên làm việc này — không phải suy luận. Cũng đã chạy lại từ đầu (`docker compose down -v && up -d`) để xác nhận toàn bộ `V1`…`V8` áp được liên tục trên schema rỗng — khớp đúng kịch bản k8s sẽ gặp (`doc/14-devops-trien-khai.md` mục 5.3).

#### 3.2.5. Quy tắc sinh dữ liệu bệnh nhân giả [NHÁP — suy ngược từ V13, 2026-12-11]

[LƯU Ý] **Nguồn gốc mục này:** đầu `V13__reseed_vietnamese_demo_data.sql` ghi bộ dữ liệu được "sinh bằng script từ một bộ dữ liệu duy nhất", nhưng **script đó không có trong repo** (`git ls-files` không có file sinh seed nào; các lớp `*CodeGenerator` trong `Backend/.../rule/` là lớp sinh mã lúc chạy, không phải script seed). Các quy tắc dưới đây do **đọc ngược 33 dòng `patient`** trong `V13` / `Frontend/src/shared/api/mock/seed.ts` và đo trực tiếp, **không phải** bản chép lại của script gốc. Nhóm chưa xác nhận; nếu tìm lại được script gốc thì đối chiếu và sửa mục này theo script.

Mục đích: ai thêm bệnh nhân mới vào seed (file `V…__seed_…` mới, xem `database/README.md`) thì làm **cùng kiểu**, để dữ liệu không lộ ra là chắp vá và để `V13`, `seed.ts`, `his-orders.json` khớp nhau (mục 3.2.1).

**Nguyên tắc chung (bất biến, `README.md` mục 0 và `AGENTS.md` mục 3):** mọi giá trị là hư cấu, **không** lấy từ người thật, **không** lấy từ ảnh chụp màn hình tham chiếu. Tên người xuất hiện trong ảnh tham chiếu không được đưa vào seed. Không dùng tên, mã, số điện thoại của người quen hay thành viên nhóm.

| Trường | Quy tắc quan sát được | Ví dụ giả |
|---|---|---|
| `patient_code` | `BN` + 7 chữ số, **tăng dần theo `id`**, hai số đầu `26` (đoán là năm 2026), khoảng cách giữa hai mã liền nhau ngẫu nhiên (đo được từ 1 đến 62). Duy nhất (`UK(patient_code)`, `02-erd.md` mục 6). Id 31–33 thêm sau vẫn nối tiếp dãy | `BN2608436` … `BN2609216` |
| `full_name` | Họ + tên đệm + tên, viết hoa chữ cái đầu, có dấu. **Họ** lấy từ nhóm họ phổ biến ở Việt Nam (Nguyễn, Trần, Lê, Phạm, Hoàng, Vũ, Đặng, Bùi…), hai họ Nguyễn/Trần/Lê/Bùi có thể lặp, còn lại mỗi họ một lần. **Nữ:** tên đệm đầu luôn là `Thị` (16/16 người nữ). **Nam:** tên đệm lấy trong `Văn`, `Minh`, `Quốc`, `Quang`, `Đức`, `Gia`, `Công`. 22 người có 3 chữ, 11 người (đều là nữ) có 4 chữ nhờ thêm một tên đệm thứ hai. Tên không trùng nhau. Tên là tổ hợp ngẫu nhiên, **không** phải tên người có thật | `Lê Thị Hương`, `Nguyễn Thị Ngọc Ánh` |
| `gender` | `M`/`F`, phân bố gần đều (17 nam, 16 nữ); khớp với tên đệm ở trên | `M` |
| `date_of_birth` + `dob_precision` | Năm sinh từ 1947 đến 2015 (có đủ người cao tuổi, người trẻ và trẻ em: id 14 sinh 2008, id 17 sinh 2015, id 22 sinh 2012). 27/33 người có `DAY` (ngày sinh đủ). **Phần không biết thì điền `01`**: `YEAR` lưu `<năm>-01-01`, `MONTH` lưu `<năm>-<tháng>-01`. Giá trị lưu vì thế **không** phải ngày sinh thật, tuổi chỉ tính qua `AgeCalculator` (hiển thị `1958`, `06/1975`, `~68`). Không ngày sinh: `date_of_birth = NULL`, `dob_precision` giữ mặc định `DAY` | id 2 `1958-01-01`/`YEAR`; id 3 `1975-06-01`/`MONTH`; id 5 `NULL`/`DAY` |
| `social_insurance_no` | **15 ký tự = 2 chữ cái + 1 chữ số + 2 chữ số + 10 chữ số.** 2 chữ cái là nhóm đối tượng (`HT`, `GD`, `HC`, `DN`, `CN`); 1 chữ số là mức hưởng (2, 3 hoặc 4); **2 chữ số tiếp theo là mã tỉnh/thành đúng với `address`** (đã đối chiếu cả 29 dòng có BHXH: `01` Hà Nội, `79` TP.HCM, `48` Đà Nẵng, `31` Hải Phòng, `92` Cần Thơ, `38` Thanh Hóa, `30` Hải Dương, `56` Khánh Hòa, `46` Huế, `75` Đồng Nai, `74` Bình Dương, `40` Nghệ An); 10 chữ số cuối ngẫu nhiên. Cố ý **để trống** cho một số người: id 4, 5, 25, 30 | `HT4011213593422` (`HT` · `4` · `01` Hà Nội · 10 số) |
| `phone` | 10 chữ số, bắt đầu `0`, đầu số di động Việt Nam hợp lệ: `03x`, `07x`, `08x`, `09x`, rải đều nhiều đầu số (20 đầu số khác nhau cho 32 số). Để trống ở id 5 | `0335356056` |
| `address` | Một dòng, **địa danh có thật nhưng số nhà/ngõ/căn hộ là bịa**. Nhiều kiểu để giao diện thử độ dài khác nhau: `Số N đường X, phường Y, quận Z, <thành phố>`; có `ngõ`/`phố`; số nhà dạng `215/9`; chung cư (`Căn hộ B1205, chung cư …`); nông thôn (`Xóm 3, xã …, huyện …`; `Tổ 7`; `Khối 5`). Trải đều Hà Nội, TP.HCM, Đà Nẵng, Hải Phòng, Cần Thơ, Huế và một số tỉnh. Để trống ở id 5 | `Số 8 đường Nguyễn Trãi, phường Thanh Xuân Trung, quận Thanh Xuân, Hà Nội` |
| `created_at`, `created_by` | Mốc thời gian cố định, đo được từ 29/10/2026 đến 04/12/2026, **không** tăng đều theo `id` (ví dụ id 8 sớm hơn id 7); ngày seed sẽ "cũ" so với ngày demo thật, xem D12-02; `created_by = 'ktv'` cho cả 33 dòng | `2026-10-29 02:10:00`, `ktv` |

**Dòng "đặc biệt" phải giữ.** Một số bệnh nhân không sinh ngẫu nhiên mà được **gán vai trò** để test case và tài liệu khác còn đúng (đầu `V13` ghi rõ). Không đổi các dòng này nếu không sửa luôn tài liệu/test tham chiếu:

| `id` | Vai trò trong dữ liệu | Tham chiếu |
|---|---|---|
| 1 | Ngày sinh đủ ngày; khớp hoàn toàn với HIS | `his-orders.json` (`HISO2026110500007`) |
| 2 | Chỉ có năm sinh; **lệch ngày sinh với HIS** (RIS `1958`, HIS `1952`) | known issue README 2.5, TC-08 |
| 3 | Chỉ có tháng sinh; **lệch họ tên** với HIS | RC-01, TC-13 |
| 4 | Không có BHXH; BHXH này lại **trùng với một người khác phía HIS** | RC-07 (case C) |
| 5 | Không có ngày sinh, số điện thoại, địa chỉ (hồ sơ tối thiểu) | `AgeCalculator`, hiển thị `—` |
| 7 | **Lệch giới tính** với HIS; có ca bị hủy | RC-12, TC-13 |
| 9, 10 | Có ảnh DICOM thật trong Orthanc cục bộ (qua ca chụp `study.id` 10 và 11) | TC-12, TC-16 |
| 31–33 | Ba bệnh nhân nội trú thêm sau (2026-12-05), mỗi người một giường chưa test nào dùng | IN-26 |

**Quan hệ với các bảng khác** (chi tiết số lượng ở mục 3.2.1): mỗi bệnh nhân đi kèm một `imaging_order`, `clinical_snapshot` riêng; bệnh nhân nội trú có `bed_assignment` và mã buồng/giường theo `doc/17`; nội dung báo cáo và lâm sàng theo từng dịch vụ chụp. Hai "bệnh nhân HIS" `BN2609124`, `BN2609135` chỉ có trong `his-orders.json`, cố ý **không** có dòng `patient`.

**Khi thêm bệnh nhân mới vào seed:**
1. Thêm bằng file migration mới `V15__seed_…` (`V14` đã dùng; không sửa `V13`/`V14` đã vào main — `AGENTS.md` mục 7). Dùng `id` và `patient_code` nối tiếp dãy, không trùng. Cách nhanh nhất: sao `database/tools/gen_seed_patients.py`, đổi `RANDOM_SEED`, `COUNT`, tên file đầu ra (script đọc `V13` để không trùng, nên với V15 phải cho nó đọc thêm V14).
2. Dùng đúng quy tắc ở bảng trên. Đừng để mã tỉnh trong BHXH lệch với địa chỉ.
3. Sửa **cả ba nơi** (mục 3.2.1): migration, `Frontend/src/shared/api/mock/seed.ts`, và nếu bệnh nhân có phía HIS thì `Backend/src/main/resources/his-mock/his-orders.json`. Thêm tên bệnh nhân vào chỗ nào khác (ví dụ test) cũng phải là tên giả.
4. Test backend **bỏ qua** các migration seed (`support.SchemaMigrationsAfterSeedConfig.SEED_VERSIONS`, hiện có `13`). Thêm một migration seed mới thì khai báo phiên bản của nó ở đó, nếu không test sẽ nạp cả dữ liệu seed.
5. Cập nhật bảng số lượng ở mục 3.2.1, và kiểm tra các test hay tài liệu có đếm số bệnh nhân/ca chụp (chưa rà trong lần viết này).

[LƯU Ý] **Mã bệnh nhân lúc chạy khác mã trong seed.** Bệnh nhân tạo qua giao diện được `PatientCodeGenerator` cấp mã `BN` + `yyMMdd` + 3 chữ số trong ngày (ví dụ `BN261205001`). Mã trong seed (`BN` + 7 chữ số, như `BN2608436`) **không** theo công thức đó. Hai kiểu cùng tồn tại được vì cột chỉ yêu cầu duy nhất, nhưng định dạng mã chưa chốt (`02-erd.md` mục 9, [CHƯA CHỐT]) nên chưa nên viết test giả định một định dạng duy nhất cho mọi bệnh nhân.

**`V14` (50 bệnh nhân thêm ngày 2026-12-11) khác `V13` ở chỗ có script thật trong repo:** `database/tools/gen_seed_patients.py`, dùng đúng các quy tắc ở bảng trên (nên bảng trên vừa là suy ngược từ V13 vừa là đặc tả của script). Khác biệt có chủ ý của V14 so với V13: **cả 50 người đều đủ thông tin** (`dob_precision = DAY`, có BHXH, điện thoại, địa chỉ; không có dòng "hồ sơ tối thiểu"), 25 nam / 25 nữ, tuổi 3–88 (3 trẻ dưới 18, 20 người từ 60 tuổi trở lên; trẻ em dùng nhóm BHXH `GD`), địa chỉ nông thôn kết thúc bằng cấp tỉnh. Script dùng seed cố định (`RANDOM_SEED = 20261211`) và **V14 đã commit là nguồn sự thật** — chạy `python database/tools/gen_seed_patients.py --check` để biết file còn khớp script (thoát mã 1 nếu lệch). Chạy script không kèm `--check` sẽ **ghi đè V14** và in khối TypeScript cho `seed.ts`: chỉ làm khi cố ý, vì sửa V14 đã áp lên DB của người khác làm Flyway báo lệch checksum.

[CHƯA CHỐT] Câu hỏi mở của mục này: **D12-06** ở mục 6.

---

#### 3.2.6. Lịch sử khám cũ cho 10 bệnh nhân (V16, 2026-12-12) [NHÁP]

Mục đích: màn **"Lịch sử khám"** (IN-27, `GET /patients/{id}/timeline`) cần bệnh nhân có nhiều lần khám để xem. V13 chỉ cho mỗi bệnh nhân **một** chỉ định, nên `V16` thêm các lần khám **trước** lần hiện tại. Toàn bộ là hư cấu; không đụng dữ liệu V13/V14 (chỉ INSERT).

| Bệnh nhân (id) | Lần hiện tại (V13) | Lần khám cũ thêm (ngày — khoa — dịch vụ) |
|---|---|---|
| 1 | 29/10/2026 Cấp cứu, đau đầu cấp, CT sọ não | 04/03/2026 Nội (**do `bslamsang`**) — X-quang ngực; 12/08/2026 Nội **nội trú** 203/203.2 — CT sọ não + X-quang ngực (một lần khám hai ca) |
| 2 | 30/10/2026 Nội nội trú, ho kéo dài | 20/07/2026 Nội — CT ngực |
| 3 | 30/10/2026 Nội nội trú, chóng mặt | 22/05/2026 Cấp cứu — X-quang ngực; 10/09/2026 Nội — CT sọ não |
| 4 | 30/10/2026 Ngoại, đau hạ sườn phải | 05/06/2026 Nội (BS. Trần Quốc Bảo) — siêu âm bụng; 18/09/2026 Ngoại (**do `bslamsang`**) — siêu âm bụng |
| 5 | 31/10/2026 Ngoại, đau thắt lưng | 17/04/2026 Nội — X-quang ngực; 30/08/2026 Cấp cứu — CT sọ não |
| 6 | 31/10/2026 Nội, khó thở | 25/02/2026 Nội — X-quang ngực; 08/06/2026 Nội — X-quang ngực |
| 12 | 13/11/2026 Ngoại nội trú, đau thắt lưng | 19/01/2026 Nội — siêu âm bụng; 05/09/2026 Ngoại — X-quang cột sống thắt lưng |
| 15 | 18/11/2026 Nội nội trú, viêm phổi | 11/04/2026 Nội — X-quang ngực + siêu âm bụng; 02/10/2026 Nội — X-quang ngực |
| 19 | 26/11/2026 Ngoại nội trú, sau mổ | 02/03/2026 Nội — siêu âm bụng; 06/11/2026 Ngoại nội trú 302/302.2 — CT ngực; 14/11/2026 Ngoại nội trú — X-quang ngực (kèm mục **phẫu thuật** ngày 10/11/2026) |
| 21 | 30/11/2026 Cấp cứu nội trú, nghi đột quỵ | 09/02/2026 Nội — MRI sọ não; 30/06/2026 Cấp cứu — X-quang ngực; 22/09/2026 Nội — CT sọ não |

- **Mỗi lần khám cũ** có đủ: chỉ định (`source = MANUAL`, không có phía HIS nên `his-orders.json` **không đổi**), ca chụp `APPROVED` (6 dòng `study_status_history` đúng nhịp ca 1 của V13), báo cáo phiên bản 1 `APPROVED`, và snapshot lâm sàng (bệnh sử, tiền sử, sinh hiệu, xét nghiệm, đơn thuốc; có mục phẫu thuật ở BN 19). Nội dung **khác** lần hiện tại (khác dịch vụ / khoa / chẩn đoán) và nối mạch với nhau (ví dụ BN 1: bóng tim to ở phim 3/2026, ổ khuyết hạch nền ở CT 8/2026; BN 19: khối phổi 11/2026, rồi hậu phẫu).
- **Demo D34** (`06-rbac-matrix.md` mục 5): đăng nhập `bslamsang` xem BN 1 hoặc BN 4 thì **thấy lâm sàng** ở lần khám do `BS. Lâm Sàng (demo)` chỉ định, còn các lần của bác sĩ khác chỉ thấy ca chụp + báo cáo, phần lâm sàng hiện "không có quyền xem" (`clinical_restricted`). Các tài khoản khác thấy tất cả.
- `study_instance_uid` là UID **giả** (`…498.10000100` trở đi), không có ảnh trong Orthanc: bấm "Xem ảnh" ở các ca cũ sẽ không mở được ảnh. Lần khám nội trú cũ chỉ ghi chữ `room`/`bed` trên chỉ định, **không** tạo `bed_assignment`, không đổi cờ giường/buồng.
- **Nguồn sự thật:** `database/tools/gen_seed_history.py` (một bộ dữ liệu → `V16` và khối TypeScript chép sang `Frontend/src/shared/api/mock/seed.ts`). `python database/tools/gen_seed_history.py --check` báo lệch nếu `V16` không còn khớp script. Sửa `V16` đã áp lên DB người khác làm Flyway báo lệch checksum — muốn đổi dữ liệu thì thêm `V17`.
- Test backend bỏ qua V16 (`SEED_VERSIONS` có `16`).

#### 3.2.7. Chỉ định + ca chụp cho 50 bệnh nhân V14 (V17, 2026-12-12) [NHÁP]

Mục đích: 50 bệnh nhân của V14 chỉ có hồ sơ nên không hiện ở worklist. `V17` cho **mỗi người một chỉ định + một ca chụp** để họ có mặt ở worklist và dùng được cho demo. Chỉ INSERT, không sửa V13/V14/V16.

- **Thời điểm:** chỉ định = 15–60 phút sau `created_at` của bệnh nhân (V14: 06–10/12/2026); ca chụp lên lịch +30 phút. Tất cả **ngoại trú** (không tạo `bed_assignment`, không đổi cờ giường/buồng); `source = MANUAL`, không có phía HIS nên `his-orders.json` **không đổi**.
- **Trạng thái ca (đủ 7 giá trị):** `APPROVED` 12, `SCHEDULED` 12, `UNREAD` 8, `READING` 6, `READ` 5, `APPROVING` 5, `CANCELLED` 2; gán ngẫu nhiên có seed cố định (`RANDOM_SEED = 20261212`). Lịch sử trạng thái đủ chuỗi tới trạng thái hiện tại; ca hủy có lý do. Báo cáo: `DRAFT` (chỉ kỹ thuật + mô tả) cho `READING`, `FINAL` cho `READ`/`APPROVING`, `APPROVED` cho `APPROVED`; `SCHEDULED`, `UNREAD`, `CANCELLED` chưa có báo cáo.
- **Kịch bản lâm sàng** (mẫu chung, chọn theo tuổi: <18 chỉ chấn thương đầu hoặc ho; ≥60 ưu tiên chóng mặt/khó thở/đau lưng…): đau đầu → CT sọ não; chấn thương sọ não nhẹ → CT sọ não; chóng mặt → MRI sọ não; ho → X-quang ngực; khó thở → CT ngực; đau thắt lưng → X-quang cột sống; đau hạ sườn phải → siêu âm bụng; tầm soát gan mật → siêu âm bụng; khám sức khỏe → X-quang ngực. Mỗi kịch bản có 2 biến thể kết quả (bình thường / bất thường). Khoảng 15% chỉ định ở khoa Nội/Ngoại gán cho `BS. Lâm Sàng (demo)` (để `bslamsang` thấy thêm ca của mình).
- `study_instance_uid` là UID **giả** (`…498.10000300` trở đi) — chỉ ca đã có ảnh (không phải `SCHEDULED`/`CANCELLED`) mới có UID; không có ảnh trong Orthanc nên "Xem ảnh" không mở được ảnh.
- **Nguồn sự thật:** `database/tools/gen_seed_worklist.py` (đọc `V14` để lấy tuổi/giới/`created_at`, dùng chung hằng số với `gen_seed_history.py`); `--check` báo lệch; muốn đổi dữ liệu thì thêm `V18`, không sửa `V17` đã áp.
- Hệ quả: các bệnh nhân này **chưa có lịch sử khám cũ** (chỉ lần khám hiện tại) — màn "Lịch sử khám" của họ chỉ có một thẻ. Test backend bỏ qua V17 (`SEED_VERSIONS` có `17`).

## 3.3. Ảnh DICOM — đang chờ, chưa chọn bộ cụ thể

Nhóm có bộ ảnh riêng nhưng **chưa tải về được** tại thời điểm viết tài liệu này — không đoán, không chọn bộ thay. Dưới đây là tiêu chí để nhóm tự chọn, và việc phải làm **sau khi** có ảnh.

### 3.3.1. Tiêu chí chọn bộ ảnh

| Tiêu chí | Yêu cầu |
|---|---|
| Ẩn danh | Đã ẩn danh sẵn (ví dụ bộ công khai từ TCIA — The Cancer Imaging Archive, hoặc tương đương) — nguyên tắc bất biến README mục 0, R-03 |
| Modality | [CHƯA CHỐT] **Chưa được nhóm xác nhận.** Đề xuất của `01-scope.md` mục 8 (câu 9) là **CR + CT** — CR nhẹ, mở nhanh để kiểm chứng đường ảnh chạy được; CT có nhiều lát để kiểm chứng viewer cuộn được series lớn |
| Số study tối thiểu | 1–2 study (đủ cho IN-19 — không cần nhiều hơn) |
| Dung lượng | Đủ nhỏ để tải qua mạng thường và đẩy vào Orthanc trong vài phút — một study CT vài trăm lát có thể vài trăm MB, nên ưu tiên study CT **ít lát** nếu có lựa chọn |
| Giấy phép dùng lại | Phải cho phép dùng lại trong mục đích giáo dục/phi thương mại (hầu hết bộ TCIA ở dạng CC BY hoặc tương đương — kiểm tra giấy phép cụ thể của từng collection trước khi dùng) |
| Mở được trong Orthanc/OHIF | Cú pháp DICOM chuẩn (transfer syntax phổ biến, ví dụ Explicit VR Little Endian) — tránh bộ dùng transfer syntax nén lạ cần plugin transcode riêng |

### 3.3.2. Tag DICOM phải sửa trước khi nạp

Danh sách đầy đủ lý do + mapping: **`07-pacs-dicom.md` mục 7** (không chép lại). Tóm tắt các tag **phải đổi** để khớp bệnh nhân giả trong RIS trước khi `storescu`:

| Tag | Tên | Đổi thành (ví dụ, khớp `BN2608436`) |
|---|---|---|
| `(0010,0020)` | `PatientID` | `BN2608436` |
| `(0010,0010)` | `PatientName` | `Nguyen^Van^Gia A` (xem [CHƯA CHỐT] quy tắc tách ở `07-pacs-dicom.md` mục 4.1 — chưa chốt, dùng tạm dạng "để cả vào thành phần đầu") |
| `(0010,0030)` | `PatientBirthDate` | `19580315` (nếu dùng `BN2608436`, `dob_precision=DAY`) — [CHƯA CHỐT] xem `07-pacs-dicom.md` mục 4.2 cho ca `dob_precision` khác `DAY` |
| `(0010,0040)` | `PatientSex` | `M` |
| `(0008,0050)` | `AccessionNumber` | **Phải khớp đúng** `study.accession_number` của ca đã tạo trong RIS (ví dụ `2026102900002`) — đây là khóa nối, sai tag này thì nút "Xem ảnh" vẫn mở được (dựa vào `study_instance_uid` nhập tay) nhưng mất tính minh họa "khóa nối ba chiều" |

### 3.3.3. Lệnh mẫu sửa tag (chưa chạy thử — chưa có file ảnh để thử)

[CHƯA CHỐT] **Chưa kiểm chứng** — chưa có bộ ảnh thật để chạy lệnh này. Công cụ sửa tag DICOM phổ biến là `dcmodify` (bộ **DCMTK**, khác `dcm4che` — `dcm4che` ở `07-pacs-dicom.md` chỉ dùng cho thao tác mạng `storescu`/`findscu`/`echoscu`; sửa tag trong file là một việc khác, cần tool khác):

```bash
# Vi du: sua 4 tag cho mot file DICOM truoc khi day vao Orthanc (cu phap DCMTK dcmodify).
dcmodify \
  -i "PatientID=BN2608436" \
  -i "PatientName=Nguyen^Van^Gia A" \
  -i "PatientBirthDate=19580315" \
  -i "PatientSex=M" \
  -i "AccessionNumber=2026102900002" \
  duong/dan/den/file.dcm
```

Sau khi sửa tag, dùng đúng lệnh `storescu` đã có ở `07-pacs-dicom.md` mục 5.1 để đẩy vào Orthanc (không chép lại ở đây).

### 3.3.4. Chỗ đặt ảnh

**Không commit vào git** (ảnh DICOM nặng, không thuộc mã nguồn). Đề xuất: thư mục riêng ngoài repo (ví dụ `~/vr-ris-dicom-samples/`), hoặc nếu cần chia sẻ trong nhóm thì dùng Google Drive/tương đương — **không đưa link hay ảnh thật vào bất kỳ file nào trong repo**.

### 3.3.5. [CHƯA CHỐT] Câu hỏi còn mở (bắt buộc chốt trước tuần 7)

Modality demo cuối cùng (CR + CT, hay khác) — đề xuất ở `01-scope.md` mục 8 câu 9 **vẫn chưa được nhóm xác nhận** tính đến ngày viết tài liệu này. Hạn chốt: muộn nhất tuần 4–5 (đúng như `01-scope.md` đã ghi) — tài liệu này không đẩy hạn, chỉ nhắc lại.

---

## 4. Kịch bản demo 10 bước

Viết lại từ đầu theo đúng yêu cầu (không chép `01-scope.md` mục 6), **cùng luồng chính, thêm chi tiết thao tác/dữ liệu/lệnh** — không mâu thuẫn với file đó.

| # | Vai trò đăng nhập | Thao tác | Dữ liệu dùng | Lệnh chạy kèm | Kết quả mong đợi trên màn hình | Trạng thái sau | TC |
|---|---|---|---|---|---|---|---|
| 1 | — | Triển khai cụm | — | `kubectl apply -k deploy/k8s` (`doc/14-devops-trien-khai.md` mục 8.2) | Mọi pod `Running`/`Ready`; mở `http://localhost:8080` thấy trang đăng nhập | — | — |
| 2 | `ktv` | Đăng nhập, tạo bệnh nhân + chỉ định + ca chụp mới | Nhập tay (ví dụ bệnh nhân "Demo Giả K", dịch vụ `CT-SN`, máy `CT-01`) | — | Ca mới ở tab **Chờ**, trạng thái "Chờ thực hiện", có mã phiếu tự sinh | `SCHEDULED` | TC-02 |
| 3 | `ktv` (thao tác trên máy host) | Đẩy ảnh DICOM mẫu vào Orthanc; nhập tay `study_instance_uid` vào ca; chuyển sang "Chưa đọc" | Bộ ảnh mẫu (mục 3.3 — **chưa có**) | `storescu -c VRRIS_PACS@localhost:4242 --bind SIM_CT01 <thư-mục-study>` (`07-pacs-dicom.md` mục 5.1) | Không có lỗi kết nối DICOM; ca vẫn ở tab **Chờ chụp / Chờ đọc**, trạng thái "Chưa đọc", nút "Xem ảnh" xuất hiện | `UNREAD` | TC-03, TC-15 |
| 4 | `bscdha` | Đăng nhập, mở ca vừa tạo | Ca từ bước 3 | — | Trạng thái "Đang đọc"; bấm "Xem ảnh" mở đúng OHIF, đúng study | `READING` | TC-04 |
| 5 | `bscdha` | Nhập kỹ thuật + kết luận, lưu báo cáo | — | — | Trạng thái "Đọc xong" | `READ` | TC-05 |
| 6 | `bsduyet` | Đăng nhập, mở ca để duyệt, duyệt | Ca từ bước 5 | — | Trạng thái "Duyệt xong"; ca tự chuyển sang tab **Duyệt xong** (không còn ở tab "Đang duyệt") | `APPROVED` | TC-06 |
| 7 | `admin` | Mở màn audit log | — | — | Thấy đủ dòng ghi lại các bước 2, 3 (nếu RIS ghi lúc nhập `study_instance_uid`), 4 (`VIEW_IMAGE`), 5, 6 | — | TC-07 |
| 8 | `admin` (hoặc `ktv`) | Mở "Danh sách lệch dữ liệu" (nếu đã có màn này — [CHƯA CHỐT] xem cảnh báo dưới), xem ca `BN2608473` | `identity_conflict` có sẵn từ V7 | — | Thấy dòng `PENDING`, năm sinh RIS `1958` ≠ HIS `1952`, **không** tự động ghi đè | — | TC-08 |
| 9 | Bất kỳ (xem worklist) | Kiểm tra cột Tuổi cho `BN2608436`, `BN2608473`, `BN2608484`, `BN2608553` | 4 bệnh nhân seed, đủ 4 kiểu `dob_precision`/NULL | — | Tuổi chính xác / tuổi xấp xỉ (`~`) / "—" — **không ca nào ra "0"** | — | TC-09 |
| 10 | `ktv` | Hủy một ca chưa có ảnh | `study.id=7` (hoặc 8, 9 — seed sẵn, `SCHEDULED`, chưa có ảnh) | — | Ca chuyển "Đã hủy" (đề xuất `CANCELLED` — [CHƯA CHỐT] Frontend/README hiện chưa có trạng thái này, xem mục 6); yêu cầu nhập lý do | `CANCELLED` | TC-12 |

[LƯU Ý] **Bước 8 cảnh báo:** `01-scope.md` mục 11 đã ghi "Frontend chưa có… màn danh sách lệch dữ liệu HIS ↔ RIS" — nếu đến tuần 8 màn này vẫn chưa code, bước 8 phải đổi sang "xem trực tiếp trong DB qua DBeaver" làm phương án thay thế khi demo (không phải lỗi của kịch bản, lỗi của tiến độ code — ghi vào nợ kỹ thuật nếu xảy ra).

### 4.1. Thời lượng ước tính

| Nhóm bước | Thời gian |
|---|---|
| 1 (triển khai, chờ pod Ready) | 2–5 phút (tùy máy, lần đầu kéo image Orthanc/OHIF chậm hơn các lần sau) |
| 2–3 (tạo ca, đẩy ảnh) | 3–5 phút |
| 4–6 (đọc, duyệt) | 5–8 phút (phụ thuộc người demo gõ báo cáo nhanh hay chậm) |
| 7–10 (audit, đối chiếu, tuổi, hủy) | 5 phút |
| **Tổng** | **~20 phút** — đủ cho một buổi nghiệm thu nội bộ, còn dư thời gian hỏi-đáp |

### 4.2. Điều kiện chuẩn bị trước demo

- Cụm k8s đã `kubectl apply -k deploy/k8s` **trước** buổi demo ít nhất 10 phút (để image Orthanc/OHIF kéo xong nếu lần đầu chạy trên máy đó).
- Bộ ảnh DICOM mẫu đã tải, đã sửa tag (mục 3.3), đã kiểm thử `storescu`/`echoscu` một lần **ngoài buổi demo** — README mục 7.4 đã ghi rủi ro "ảnh DICOM mẫu không tương thích Orthanc/OHIF", cách giảm là thử trước tuần 4–5, không phải chờ tới lúc demo.
- Máy demo đã đóng các tiến trình chiếm cổng `8080`/`4242`/`8042`/`8043`/`3308` (`doc/14-devops-trien-khai.md` mục 8.4).

### 4.3. Cách reset để demo lại từ đầu

```bash
kubectl delete -k deploy/k8s     # xóa toàn bộ, kể cả PVC (mất ca vừa tạo ở bước 2 — chủ ý)
kubectl apply -k deploy/k8s      # dựng lại từ migration V1-V17 sạch
```

Ca tạo ở bước 2 **không phải seed** (nhập tay) nên sau khi reset, bước 2 lại tạo đúng một ca mới — demo lặp lại được nhiều lần không cần sửa gì thêm.

### 4.4. Phương án dự phòng cho hai rủi ro (README mục 7.4)

| Rủi ro | Phương án dự phòng |
|---|---|
| **Ảnh DICOM mẫu không tương thích Orthanc/OHIF** | Có sẵn 1–2 ảnh chụp màn hình OHIF đã mở thành công (chụp lúc diễn tập trước) để chiếu thay nếu `storescu` lỗi ngay tại chỗ — bước 3–4 chuyển thành "đã làm trước, đây là kết quả" + giải thích miệng. Không dừng demo để debug DICOM trước người chấm |
| **Kubernetes trục trặc** (`kubectl apply` lỗi, pod không lên) | Phương án hai lớp: (a) `docker compose -f deploy/compose/docker-compose.full.yml up -d` (chạy cùng image, không cần k8s — `doc/14-devops-trien-khai.md` mục 1); (b) nếu cả Docker cũng trục trặc, chạy trực tiếp `mvn spring-boot:run` (Backend) + `npm run dev` (Frontend) + `database/docker-compose.yml` (chỉ MySQL) — mất phần Orthanc/OHIF (bỏ qua bước 3–4, demo từ bước 2 rồi nhảy thẳng sang nhập báo cáo tay cho một ca seed sẵn đã có ảnh "giả định") |

### 4.5. Bước nào làm tay vì phần tự động là H-01/H-02

**Nói thật, không giấu** (đúng yêu cầu của người giao việc):

- **Bước 3** (nhập tay `study_instance_uid` + tự chuyển "Chưa đọc") **là thao tác tay thay cho H-02** (PACS tự báo RIS khi nhận đủ ảnh) — README mục 2.3 đã ghi rõ đây là giả định tạm, không phải luồng đích.
- **Không có bước nào** mô phỏng H-01 (RIS đẩy Modality Worklist cho máy chụp) — máy giả lập (`storescu`) không lấy thông tin bệnh nhân từ RIS qua MWL, mà dùng đúng tag đã sửa tay trước (mục 3.3.3). Đây là lý do `AccessionNumber` trong ảnh phải được gõ **khớp tay** với RIS, không phải máy tự lấy.
- **Không có bước nào** mô phỏng H-03 (gửi/nhận HL7 thật qua MLLP) — TC-14 (mục 3.1) đã ghi đây là giới hạn đã biết, không chạy được trong 8 tuần.

---

## 5. Sơ đồ

Không cần sơ đồ mới cho tài liệu này (không có luồng mới ngoài những gì `03-state-machine.md`, `04-his-ris-reconciliation.md`, `05-luong-ngoai-le.md` đã vẽ) — kịch bản demo ở mục 4 là một **bảng các bước**, không phải một luồng cần biểu đồ riêng.

---

## 6. Câu hỏi còn mở

| # | Câu hỏi | Mục | Chặn việc gì |
|---|---|---|---|
| D12-01 | Modality demo cuối cùng (CR+CT hay khác) — kế thừa từ `01-scope.md` mục 8 câu 9, **vẫn chưa chốt** | 3.3.5 | Chọn + tải bộ ảnh DICOM mẫu, muộn nhất tuần 4–5 |
| D12-02 | [LƯU Ý] **Rủi ro mới phát hiện khi viết tài liệu này:** mọi `scheduled_at`/`ordered_at`/`detected_at` trong `V7`/`V8` là ngày cố định (29–31/10/2026, 05/11/2026). Demo thật diễn ra tuần 8 (~đầu/giữa tháng 12/2026 theo lịch README mục 7.1) — bộ lọc "Hôm nay"/"Hôm qua" (TC-18) **sẽ ra rỗng** vì không có `study` nào có `scheduled_at` đúng ngày demo. Hai hướng: (a) viết thêm một migration `V9` ngay trước buổi demo để seed vài ca có ngày = ngày demo thật (không làm trong tài liệu này vì chưa biết ngày demo chính xác); (b) chấp nhận bộ lọc "Hôm nay" trống trong demo, chỉ minh họa "−30 ngày"/"Tất cả". **Đề xuất (a)**, nhưng cần nhóm xác nhận ngày demo trước khi viết `V9` | 3.1 (TC-18), 4 | Demo tuần 8 — phải xử lý **trước** buổi demo, không phải việc của tài liệu này vì chưa biết ngày chính xác |
| D12-03 | "Danh sách lệch dữ liệu" (bước 8 mục 4) — Frontend có kịp code trước tuần 8 không | 4 | Kịch bản demo — đã có phương án thay thế (xem cảnh báo dưới bảng mục 4) |
| D12-04 | Có cần thêm migration `V9` để minh họa `CLINICIAN` xem được đúng chỉ định của mình (TC-20) **sau khi** backend code xong đề xuất D34, hay seed hiện tại (V8) đã đủ | 3.2.1 | Không chặn 8 tuần — chỉ chặn việc *chứng minh* D34 chạy được, không chặn việc code D34 |
| D12-05 | Giữ nguyên đề xuất "không tiền tố TEST riêng" (mục 3.2.2) hay nhóm muốn đổi | 3.2.2 | Không chặn — chỉ là quy ước đặt mã |
| D12-06 | Script sinh `V13` (đầu file ghi "sinh bằng script") **không có trong repo** — tìm lại được không. **Đã giải quyết một phần (2026-12-11):** `V14` có script `database/tools/gen_seed_patients.py` trong repo. Còn lại: nhóm có muốn nâng script thành một nguồn duy nhất cho cả `V…__seed_….sql`, `seed.ts` (hiện phải chép khối TypeScript sang tay) và `his-orders.json` không | 3.2.5 | Không chặn — quy tắc 3.2.5 cho V13 vẫn là suy ngược; dữ liệu mới vẫn phải chép tay sang `seed.ts` |

---

## 7. Phát hiện mâu thuẫn và đã sửa

1. **`doc/08-hl7-message-spec.md` mục 8.2/8.3 mô tả `HisOrderSnapshot` chỉ 3 field và `JsonFileHisGateway` "chưa đọc file JSON nào"** — đây không phải mâu thuẫn mà là trạng thái *trước khi* tài liệu này thực thi đúng việc được giao ở đó ("Agent 2 sinh file JSON thật"). Đã cập nhật trực tiếp `doc/08-hl7-message-spec.md` (mục 8.2 thêm khung ghi chú, mục 12/14 đánh dấu hoàn thành) để không ai đọc nhầm là bị bỏ sót — xem mục 11 của file đó.
2. **Không có mâu thuẫn nào tìm thấy** giữa dữ liệu `V7`/`V8` và `03-state-machine.md`/`04-his-ris-reconciliation.md`/`06-rbac-matrix.md` — mọi bản ghi mới ở `V8` đều dùng đúng mã trạng thái, mã vai trò, và cấu trúc cột đã chốt ở các file đó, không đề xuất giá trị mới nào ngoài việc dùng lại.
3. **Phát hiện (không phải mâu thuẫn, là rủi ro mới):** xem **D12-02** ở mục 6 — ngày trong seed sẽ "cũ" vào lúc demo thật diễn ra. Ghi lại thành câu hỏi mở vì không tự quyết được ngày demo chính xác.
4. **`01-scope.md` mục 11 đã ghi Frontend thiếu "màn danh sách lệch dữ liệu HIS ↔ RIS"** — không phải mâu thuẫn, là xác nhận lại rằng bước 8 trong kịch bản demo (mục 4) cần phương án dự phòng, đã thêm cảnh báo ngay dưới bảng.

---

## 8. Điều kiện hoàn thành

Nối với `01-scope.md` mục 6 (kịch bản nghiệm thu) và README mục 7.2 (tuần 8: *"Demo end-to-end từ một lệnh deploy, dữ liệu giả"*):

- [x] Migration `V8` viết xong, **chạy thật thành công** trên MySQL 8.4 (mục 3.2.4).
- [x] File `his-orders.json` sinh xong theo đúng schema `doc/08-hl7-message-spec.md` mục 9, **đọc thành công thật** qua `JsonFileHisGateway` đã sửa code.
- [x] 22 test case demo/tích hợp đặc tả xong (mục 3.1), tham chiếu đúng SM-xx/RC-xx/RBAC-xx, không chép lại.
- [x] Kịch bản demo 10 bước viết xong, đúng luồng chính, không mâu thuẫn `01-scope.md` mục 6.
- [ ] Bộ ảnh DICOM mẫu — **chưa chọn, chưa tải** (mục 3.3.5, D12-01) — chặn TC-03, TC-04, TC-15, và bước 3–4 của kịch bản demo.
- [ ] Diễn tập kịch bản demo **trên cụm k8s thật** ít nhất một lần trước tuần 8 — chưa làm (máy viết tài liệu này chưa bật Docker Desktop Kubernetes, xem `doc/14-devops-trien-khai.md` mục 8.1).
- [ ] Quyết định D12-02 (seed ngày demo thật) trước buổi demo.
- [ ] Code các đề xuất chưa chạy được (`row-level D34` cho TC-20, khóa mềm/người duyệt≠người đọc cho TC-22, màn "danh sách lệch dữ liệu" cho bước 8) — thuộc phạm vi code backend/frontend, không phải tài liệu này.
