# Database VR-RIS PACS

MySQL 8.4 + Flyway, chạy bằng Docker Compose. **Mọi thành viên chạy cùng một bộ migration nên có cùng cấu trúc bảng**; dữ liệu trong bảng thì mỗi người tự do thêm/xóa trên máy mình, không cần giống nhau.

Schema bám theo `doc/02-erd.md` (v0.9, bản nháp chờ nhóm xác nhận) và `doc/diagrams/02-erd.mmd`.

## Chạy lần đầu

Cần Docker Desktop (có `docker compose`). Mở Docker Desktop lên trước, rồi:

```bash
cd database
docker compose up -d
docker compose logs -f flyway     # đợi thấy: Successfully applied 17 migrations
```

Xong. Database `vr_ris` đã có đủ 19 bảng (chưa kể `flyway_schema_history`) và dữ liệu giả để dev: 83 bệnh nhân, 104 chỉ định, 109 ca chụp.

| | Giá trị mặc định |
|---|---|
| Host | `localhost` |
| Cổng | **3308** (không phải 3306, để khỏi đụng MySQL cài sẵn trên máy) |
| Database | `vr_ris` |
| User / mật khẩu | `ris` / `ris_dev_pw` |
| Root | `root` / `root_dev_pw` |

Muốn đổi cổng hoặc mật khẩu: copy `.env.example` thành `.env` rồi sửa (`.env` không bị commit).

Vào xem dữ liệu bằng dòng lệnh:

```bash
docker compose exec mysql mysql -uris -pris_dev_pw vr_ris
```

hoặc dùng DBeaver / MySQL Workbench / IntelliJ nối vào `localhost:3308`.

## Mã hóa (từ 2026-12-12) [NHÁP]

MySQL **bắt buộc TLS** và **mã hóa dữ liệu trên đĩa** (at rest). Lý do và giới hạn ghi ở `doc/09-bao-mat-toan-ven-du-lieu.md` mục 5.3, 5.4. Những điều cần biết khi dùng hằng ngày:

- **Kết nối không TLS bị từ chối.** Driver MySQL (backend, IntelliJ, DBeaver, Workbench) mặc định tự dùng TLS, không cần chỉnh gì. Nếu bạn từng đặt `useSSL=false` trong URL thì xóa đi, hoặc dùng `sslMode=REQUIRED`. Riêng Adminer phải bật plugin `login-ssl`.
- **Đăng nhập rồi thì vẫn thấy dữ liệu thô.** Mã hóa at rest chỉ chống trường hợp có người lấy được file trên đĩa.
- **Khóa nằm ở volume `mysql_keyring`, tách khỏi `mysql_data`.** [LƯU Ý] Mất volume keyring thì **mất toàn bộ dữ liệu**. Xóa thì xóa cả hai bằng `docker compose down -v`, đừng xóa riêng một volume.
- **Volume tạo trước 2026-12-12 chưa được mã hóa.** Chọn một trong hai cách:
  - Không cần giữ dữ liệu: `docker compose down -v && docker compose up -d` (Flyway nạp lại seed, mọi bảng tự mã hóa).
  - Giữ dữ liệu: `docker compose up -d` (để nạp cấu hình mới), rồi chạy
    `docker exec -i vr-ris-mysql mysql -uroot -proot_dev_pw vr_ris < tools/encrypt-existing-volume.sql`.
    Mọi dòng trong kết quả cuối phải có `ENCRYPTION='Y'`.

## Lệnh hay dùng

| Việc | Lệnh (trong thư mục `database/`) |
|---|---|
| Bật database | `docker compose up -d` |
| Tắt, giữ dữ liệu | `docker compose stop` |
| **Xóa sạch, tạo lại từ đầu** | `docker compose down -v && docker compose up -d` |
| Sau khi `git pull` có migration mới | `docker compose run --rm flyway` |
| Xem Flyway đã chạy những gì | `docker compose logs flyway` |

## Tài khoản demo (dữ liệu giả)

Mật khẩu của cả 7 tài khoản đều là `123456`, chỉ dùng để dev. **Không để nguyên khi đưa ra ngoài máy cá nhân** (`doc/19` mục 3.3). Khớp với tài khoản trong `Frontend/README.md`.

| Tài khoản | Vai trò |
|---|---|
| `admin` | `ADMIN` |
| `bslamsang` | `CLINICIAN` |
| `ktv` | `TECHNICIAN` |
| `bscdha`, `bscdha2` | `RADIOLOGIST` |
| `bsduyet`, `bsduyet2` | `APPROVER` |

83 bệnh nhân mẫu (mã `BN26…`, họ tên kiểu phổ biến ở Việt Nam, số điện thoại và số BHXH sinh ngẫu nhiên đúng định dạng — nạp bởi `V13` — 33 người đầu — và `V14` — thêm 50 người) là **dữ liệu hư cấu**. Tuyệt đối không nhập dữ liệu bệnh nhân thật vào database này (nguyên tắc bất biến của dự án).

## Các bảng

| Migration | Bảng |
|---|---|
| `V1__ref_data.sql` | `department`, `service_item`, `device` |
| `V2__security.sql` | `app_user`, `role`, `user_role` |
| `V3__patient_order_study.sql` | `patient`, `imaging_order`, `study` |
| `V4__workflow.sql` | `study_status_history`, `report` |
| `V5__audit_and_conflict.sql` | `audit_log`, `identity_conflict` |
| `V6__clinical_snapshot.sql` | `clinical_snapshot` |
| `V18__imaging_order_ordering_doctor_user.sql` | thêm cột `imaging_order.ordering_doctor_user_id` (FK `app_user`) cho quy tắc D34; gán sẵn cho dữ liệu cũ khi họ tên khớp đúng một tài khoản bác sĩ lâm sàng, trùng tên thì để `NULL` |
| `V17__seed_worklist_for_new_patients.sql` | chỉ dữ liệu giả: **chỉ định + ca chụp cho 50 bệnh nhân V14** (id 34-83) để họ hiện ở worklist: 50 `imaging_order` ngoại trú (id 55-104), 50 `study` (id 60-109, đủ 7 trạng thái: APPROVED 12, SCHEDULED 12, UNREAD 8, READING 6, READ 5, APPROVING 5, CANCELLED 2), 28 `report`, 167 `study_status_history`, 50 `clinical_snapshot` kèm phiên bản 1, `daily_sequence`. Sinh bằng `database/tools/gen_seed_worklist.py`. Test backend bỏ qua (`SEED_VERSIONS`). Đã áp `V1…V17` trên MySQL 8.4 sạch: 83/83 bệnh nhân có chỉ định, 109 ca chụp |
| `V16__seed_exam_history.sql` | chỉ dữ liệu giả: **lịch sử khám cũ cho 10 bệnh nhân** (id 1, 2, 3, 4, 5, 6, 12, 15, 19, 21; mỗi người 1-3 lần khám trước lần hiện tại): 21 `imaging_order` (id 34-54), 23 `study` APPROVED (id 37-59), 23 `report`, 138 `study_status_history`, 21 `clinical_snapshot` kèm phiên bản 1, và `daily_sequence`. Sinh bằng `database/tools/gen_seed_history.py`. Test backend bỏ qua (`SEED_VERSIONS`). Đã áp `V1…V16` trên MySQL 8.4 sạch |
| `V15__clinical_snapshot_versioning.sql` | `clinical_snapshot_version` (mới); thêm cột `version_no`/`row_version`/`updated_at`/`updated_by` cho `clinical_snapshot` và ghi sẵn phiên bản 1 cho dữ liệu hiện có. **Là migration schema nên vẫn chạy trong test** (không thuộc `SEED_VERSIONS`) |
| `V7__seed_demo_data.sql` | chỉ có dữ liệu giả, không tạo bảng |
| `V8__rbac_and_demo_extras.sql` | chỉ bổ sung dữ liệu giả còn thiếu (tài khoản demo thứ hai, `his_order_id` khớp `his-mock/orders.json`, một ca `CANCELLED`) — không tạo bảng. Xem `doc/12-seed-data-va-kich-ban-demo.md` mục 3.2 |
| `V9__optimistic_lock_and_daily_sequence.sql` | thêm cột `row_version` (khóa lạc quan) cho `study`, `report`, `imaging_order`; tạo bảng `daily_sequence` sinh `accession_number`/`order_code` nguyên tử, khởi tạo từ dữ liệu đang có. Xem `doc/02-erd.md` mục 4.12. |
| `V10__normalize_audit_entity_type.sql` | chỉ `UPDATE`: đổi `audit_log.entity_type`/`action` viết thường cũ (ví dụ `'study'` do bản cũ của `PrintServiceImpl` ghi) thành chữ hoa, vì model nay map hai cột này sang enum Java (phân biệt hoa/thường). Không tạo bảng/cột. |
| `V11__room_bed_catalog.sql` | `room`, `bed`, `bed_assignment` — danh mục buồng/giường, hai cờ `is_full`/`is_occupied`, ràng buộc `CHECK` quy tắc mã (`103`, `103.2`) và `UNIQUE` trên cột sinh `open_bed_id`/`open_patient_id` (một giường một bệnh nhân đang nằm). Xem `doc/17-quan-ly-buong-giuong.md` |
| `V12__seed_room_bed.sql` | chỉ dữ liệu giả: 10 buồng (tầng 1 Cấp cứu, tầng 2 Nội, tầng 3 Ngoại), 40 giường, `UPDATE` hai chỉ định nội trú cũ từ `P101`/`3`, `P102`/`1` sang `201`/`201.3`, `202`/`202.1`, hai bản ghi `bed_assignment` mở. Bị bỏ qua trong test (`SchemaMigrationsAfterSeedConfig`) như V7/V8 |
| `V13__reseed_vietnamese_demo_data.sql` | chỉ dữ liệu giả: **xóa sạch** bệnh nhân / chỉ định / ca chụp / báo cáo / lịch sử trạng thái / lệch HIS / snapshot lâm sàng / xếp giường của V7, V8, V12 rồi nạp lại 33 bệnh nhân hư cấu theo kiểu tên, số điện thoại, ngày sinh, hồ sơ lâm sàng thật hơn (36 ca chụp đủ 7 trạng thái, 10 bệnh nhân nội trú đang nằm giường). Không đụng tài khoản, khoa, máy, danh mục dịch vụ, danh mục buồng/giường và `audit_log`. Bị bỏ qua trong test (`SchemaMigrationsAfterSeedConfig.SEED_VERSIONS`). Nội dung khớp từng dòng với `Frontend/src/shared/api/mock/seed.ts` và `Backend/src/main/resources/his-mock/his-orders.json` |
| `V14__seed_more_patients.sql` | chỉ dữ liệu giả: **thêm 50 bệnh nhân** (id 34-83, mã `BN2609275`…`BN2610651`), đủ thông tin (ngày sinh đủ ngày, BHXH, số điện thoại, địa chỉ). **Chỉ bảng `patient`** — chưa có chỉ định/ca chụp nên chưa hiện ở worklist; không đụng dữ liệu `V13`. Sinh bằng `tools/gen_seed_patients.py` (seed ngẫu nhiên cố định; `python tools/gen_seed_patients.py --check` kiểm file còn khớp script). Bị bỏ qua trong test (`SchemaMigrationsAfterSeedConfig`) như V7/V8/V12/V13. Quy tắc sinh: `doc/12` mục 3.2.5 |

Tổng cộng 19 bảng: 14 bảng ban đầu (`V1`–`V6`), `daily_sequence` (`V9`), `room`/`bed`/`bed_assignment` (`V11`) và `clinical_snapshot_version` (`V15`). Flyway tự tạo thêm bảng `flyway_schema_history` để ghi nhớ đã chạy file nào. Đừng sửa bảng này.

Mã trạng thái ca chụp lưu dạng chữ: `SCHEDULED`, `UNREAD`, `READING`, `READ`, `APPROVING`, `APPROVED`, và `CANCELLED`. Backend và Frontend dùng cùng mã này; nhãn tiếng Việt chỉ nằm ở giao diện. Xem `doc/02-erd.md` mục 4.5.

## Quy tắc làm việc nhóm (quan trọng)

1. **Không sửa file migration đã có trên `main`.** Flyway ghi lại checksum của từng file; sửa file cũ sẽ làm máy của mọi người báo lỗi `checksum mismatch`.
2. **Muốn đổi cấu trúc bảng: thêm file mới**, đánh số tiếp theo (hiện mới nhất là `V18`) và đặt tên dạng `V19__mo_ta_ngan.sql`. Tên file: chữ `V`, số, **hai gạch dưới**, mô tả không dấu.
3. **Trước khi tạo file mới, `git pull` để xem số version đã bị lấy chưa.** Hai người cùng tạo `V19` sẽ xung đột; người merge sau phải đổi sang `V20`.
4. **Không sửa cấu trúc bảng bằng tay trên máy** (ví dụ `ALTER TABLE` trong DBeaver) mà không có file migration. Máy bạn sẽ lệch với cả nhóm. Lỡ làm rồi thì `docker compose down -v && docker compose up -d`.
5. **Dữ liệu thì tự do.** Thêm bệnh nhân, ca chụp, báo cáo bao nhiêu tùy ý trên máy mình. Không đưa dữ liệu thử của cá nhân vào file migration; nếu cả nhóm cần thêm dữ liệu mẫu chung thì thêm một file `V…__seed_…` mới.
6. Gặp lỗi `checksum mismatch` hoặc `Detected failed migration`: chạy lệnh "xóa sạch, tạo lại" ở bảng trên.

## Ghi chú thiết kế

- **Charset/collation:** `utf8mb4` / `utf8mb4_0900_ai_ci`, theo ERD. `ai_ci` là không phân biệt dấu và hoa thường: tìm "nguyen" sẽ ra "Nguyễn". Cột `patient_code` cũng không phân biệt hoa thường (`BN2608436` và `test0001` là cùng một mã).
- **Múi giờ:** mọi `DATETIME` lưu UTC (ERD 4.7); server được đặt `+00:00`. Quy đổi sang giờ Việt Nam ở tầng hiển thị. [CHƯA CHỐT] Thực tế giao diện **không** quy đổi: giờ người dùng nhập được lưu nguyên, còn mốc do backend sinh trong container là UTC, nên hai loại lệch nhau 7 giờ — `doc/09` mục 9, S-16.
- **Không có cột tuổi.** Tuổi luôn tính từ `date_of_birth` + `dob_precision` (ERD 4.1, 4.2). Dữ liệu mẫu cố ý có đủ 4 trường hợp: đủ ngày, chỉ tháng, chỉ năm, không có ngày sinh.
- **`study_status_history` và `audit_log` là append-only**, nhưng hiện chỉ backend tự giữ quy ước (chỉ `INSERT`). Chưa có trigger hay phân quyền ở mức database [CHƯA CHỐT].
- **Chưa thêm** `UNIQUE(his_order_id)`, cờ "đã sửa tay", chỗ giữ chỉ định chờ xử lý conflict: các điểm này mới nằm ở dạng đề xuất trong `doc/04-his-ris-reconciliation.md` mục 10, chờ nhóm xác nhận ERD.

## Khi có backend Spring Boot

Backend nối vào `jdbc:mysql://localhost:3308/vr_ris` bằng user `ris`. **Cập nhật 2026-11-05 — câu hỏi "chạy Flyway ở đâu" không còn là một lựa chọn duy nhất, mà theo môi trường** (đề xuất ở `doc/14-devops-trien-khai.md` mục 5, [NHÁP] chờ nhóm xác nhận):

| Môi trường | Ai chạy Flyway | Cấu hình backend |
|---|---|---|
| Dev local (vòng hằng ngày) | **Docker Compose này** (`database/docker-compose.yml`, như từ trước tới nay) | `spring.flyway.enabled=false` (`Backend/src/main/resources/application.yml`, không đổi) |
| Staging / production | initContainer `db-migrate` (image `ris-migrations`), chạy trước backend — `doc/19` mục 5.1 | Profile `prod`: `spring.flyway.enabled=false`, backend dùng user ít quyền `ris_app` |
| Cụm Kubernetes (local, tuần 3 và 8) | **Backend tự chạy** lúc khởi động — không có container flyway riêng như docker-compose trong k8s | Profile `k8s` (`Backend/src/main/resources/application-k8s.yml`): `spring.flyway.enabled=true`, đọc `classpath:db/migration` |

Dù chạy ở đâu, cả hai đều dùng **đúng nội dung** `database/migrations/` (nguồn duy nhất): Docker Compose đọc trực tiếp qua volume; backend ở k8s đọc bản mà `maven-resources-plugin` (`Backend/pom.xml`) copy từ `database/migrations/` vào `target/classes/db/migration` lúc build — không có file `.sql` nào được chép tay/commit trùng. Cả hai cũng dùng chung bảng `flyway_schema_history` (trong cùng schema `vr_ris`) nên không bị lệch version. Test của backend (`Backend/src/test/resources/application.yml`) vẫn là cách thứ ba, riêng: tự chạy Flyway nhưng trỏ `filesystem:../database/migrations`, chạy tới `V6`, bỏ qua seed `V7`/`V8`, rồi chạy tiếp `V9` trở đi (`Backend/src/test/java/com/vrris/pacs/support/SchemaMigrationsAfterSeedConfig.java`, từ 2026-11-21).

## Trạng thái kiểm tra

- **2026-12-25:** `V1`–`V17` chạy đủ trên MySQL 8.4 của `docker compose` (TLS + mã hóa at rest). `V9` và `V10`, trước đây ghi là mới chạy trên MySQL 8.0.36, nằm trong lần chạy này.

Lần kiểm tra ngày 2026-11-07, khi mới có `V1`–`V8`:

- Cả 8 file (`V1`–`V8`, trong đó `V8` là `V8__rbac_and_demo_extras.sql`) đã chạy đúng thứ tự trên **MySQL 8.4.9 thật** (cổng `3308`, `utf8mb4` / `utf8mb4_0900_ai_ci`, `UTC`):
  - Chạy lần đầu trên schema `vr_ris` rỗng: `Successfully validated 8 migrations` → **`Successfully applied 8 migrations to schema vr_ris, now at version v8`**.
  - Xóa sạch tạo lại từ đầu (tương đương `docker compose down -v && docker compose up -d`): vẫn áp đủ `V1`–`V8` từ `<< Empty Schema >>` lên `v8` không lỗi, tạo đủ 14 bảng nghiệp vụ + bảng `flyway_schema_history` (8 dòng `success = 1`), 7 tài khoản demo (`admin`, `bslamsang`, `ktv`, `bscdha`, `bsduyet`, `bscdha2`, `bsduyet2`) và ca chụp `CANCELLED` (`id = 10`).
  - Đã sửa ghi chú cũ `"Successfully applied 7 migrations"` thành `"Successfully applied 8 migrations"` trong `database/docker-compose.yml` và tài liệu này.
- `V1`–`V7` tạo đủ 14 bảng, 23 khóa ngoại; khóa duy nhất và khóa ngoại chặn đúng dữ liệu sai; dữ liệu mẫu nhất quán với state machine. `V8` chỉ `INSERT`/`UPDATE` (không `CREATE TABLE`), xem mục "Các bảng" ở trên.
- `docker-compose.yml` đã được `docker compose config` đọc hợp lệ; tag `mysql:8.4` và `flyway/flyway:11` có trên Docker Hub.
- *(Ghi chú 2026-10-31, nay đã lỗi thời — giữ lại để biết lịch sử)*: ~~Chưa chạy được container Flyway thật (lúc viết, Docker Desktop trên máy tác giả chưa bật)~~.
