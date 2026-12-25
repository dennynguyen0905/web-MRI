# AGENTS.md — VR-RIS PACS

Hướng dẫn ngắn cho mọi agent/AI làm việc trong repo này.

> **"README mục X" (mục 0–11)** ở các tài liệu khác là bản kế hoạch dự án đã gỡ khỏi `README.md` ngày 2026-12-26 theo yêu cầu người dùng. Cần tra lại thì xem bản cuối: `git show eecc94c:README.md`. Không thêm lại vào README.

## 1. Repo này là gì

Đồ án môn học: RIS (Radiology Information System) tích hợp PACS + AI hỗ trợ đọc phim cho bệnh viện giả lập, không triển khai lâm sàng thật. Stack: React · Java Spring Boot · MySQL · Docker + Kubernetes (local). Giới thiệu, luồng chức năng, cách chạy: **`README.md`**.

## 2. Bắt buộc đọc trước khi làm

Thứ tự bắt buộc, không bỏ bước: **`README.md` → `doc/01-scope.md` → `doc/02-erd.md`**. Ba file này là gốc; mọi file khác tham chiếu ngược về chúng.

Sau đó, chọn nhánh theo việc được giao:

| Muốn làm X | Đọc |
|---|---|
| Phạm vi, IN/HOÃN, nghiệm thu | `doc/01-scope.md` |
| Tên bảng/cột, migration | `doc/02-erd.md`, `database/migrations/` |
| Trạng thái ca chụp, ai chuyển được, điều kiện | `doc/03-state-machine.md` |
| Lệch dữ liệu HIS ↔ RIS, khóa đối chiếu | `doc/04-his-ris-reconciliation.md` |
| Chụp lại / hủy / sai thông tin / mất kết nối HIS | `doc/05-luong-ngoai-le.md` |
| Ai được gọi endpoint nào | `doc/06-rbac-matrix.md` |
| DICOM, AE Title, MWL, C-STORE, deep-link OHIF, cổng xem ảnh `/api/xem-anh` | `doc/07-pacs-dicom.md` |
| HL7 v2 (`ORM`/`ORU`), `HisGateway`, idempotency | `doc/08-hl7-message-spec.md` |
| Xác thực, audit log, transaction, secret | `doc/09-bao-mat-toan-ven-du-lieu.md` |
| Mọi liên kết giữa các thành phần, khóa nối | `doc/10-lien-ket-he-thong.md` |
| Kiến trúc backend (package, ArchUnit, lát dọc) | `doc/15-kien-truc-backend.md` |
| Buồng / giường, mã `103` / `103.2`, cờ còn chỗ, chuyển giường | `doc/17-quan-ly-buong-giuong.md` |
| Deploy staging/production, secret, backup, CI/CD | `doc/19-van-hanh-production.md`, `deploy/overlays/` (cụm demo: `doc/14`) |
| API contract | `doc/api/openapi.yaml` |
| Quy ước UI, cấu trúc Frontend | `Frontend/README.md` |

**Hạng mục gắn nhãn `[HOÃN]` thì không làm**, trừ khi người dùng yêu cầu rõ. Thiếu thông tin cần thiết (ô [CHƯA CHỐT] chưa có câu trả lời) → **hỏi người dùng, không tự giả định**.

## 3. Nguyên tắc bất biến

Danh sách không được phá nếu không có quyết định rõ ràng của người dùng:

- RIS **không** lưu/xử lý ảnh DICOM — PACS là nguồn ảnh duy nhất.
- Máy chụp gửi ảnh **thẳng vào PACS**, không qua RIS.
- AI **không** tự động trả kết quả chính thức — luôn cần bác sĩ CĐHA xác nhận (human-in-the-loop).
- Mọi hành vi đọc/sửa/duyệt dữ liệu bệnh nhân phải ghi `audit_log`.
- Tích hợp dùng chuẩn mở (DICOM / HL7 / FHIR), không tự chế protocol riêng.
- **Không dùng dữ liệu bệnh nhân thật** ở bất kỳ đâu (seed, test, ảnh demo, slide). Ảnh chụp màn hình tham chiếu phải che tên/mã bệnh nhân/LSVV/`StudyInstanceUID` **trước khi** commit/upload.
- OHIF và Orthanc **không được mở công khai** — chỉ trong cụm Kubernetes local hoặc sau khi đã đăng nhập RIS. Qua Internet chỉ có một đường: cổng `/api/xem-anh`, hỏi backend ở từng request và chặn theo từng ca (`doc/07` mục 6.5).
- Stack đã chốt (React, Spring Boot, MySQL, Docker + K8s local, OHIF) không đổi nếu không có yêu cầu từ người dùng.
- **R-05 — Backend kiến trúc phân tầng** (package-by-layer, hướng phụ thuộc một chiều, kiểm bằng ArchUnit; vi phạm làm build đỏ). Mỗi tính năng làm theo **lát dọc** (rest → service → dao → model → DB), không làm "toàn bộ entity trước, toàn bộ controller sau".

## 4. Quy ước code

**Backend** (nguồn đầy đủ: `doc/15-kien-truc-backend.md`):

- Package-by-layer dưới `com.vrris.pacs`: `rest/ → service/ → service/impl/ → dao/ → hibernateDao/ → model/`, cắt ngang có `dto/`, `mapper/`, `enums/`, `exception/`, `rule/`, `integration/` (+`integration/impl/`), `audit/`, `security/`, `config/`. Hướng phụ thuộc một chiều — không đi ngược từ `model`/`dao` lên `service`/`rest`.
- **Hibernate DAO tự viết** bằng `EntityManager` + Criteria API (`BaseDao`/`AbstractHibernateDao`) — **không** dùng Spring Data JPA repository (chặn bởi luật ArchUnit L9).
- Mapping entity ↔ DTO bằng **MapStruct**. `rest` không bao giờ thấy `model` trực tiếp.
- Test tầng DAO bằng **Testcontainers (MySQL 8)**, không dùng H2 — khớp đúng dialect `database/migrations/`.
- **ArchUnit đỏ là build đỏ** (13 test cho các luật L1–L10 ở `doc/15` mục 5, `src/test/java/.../architecture/LayeredArchitectureTest.java`, chạy cùng `mvn verify`). Trước khi coi một thay đổi backend là xong: chạy `mvn verify` và phải xanh.
- `@Transactional` chỉ đặt trong `service/impl` (luật L6).
- `rule/` thuần Java, không import Spring/Hibernate/`model`/`dao`/`service` (luật L5) — đây là chỗ đặt logic nghiệp vụ như state machine, tính tuổi.
- Audit log ghi bằng AOP (`audit/Audited` + `audit/AuditLogAspect`), **đồng bộ**, không rải lệnh ghi log trong `service/impl`.
- Quy ước đặt tên lớp theo tầng: xem `doc/15-kien-truc-backend.md` mục 6.

**Frontend** (nguồn đầy đủ: `Frontend/README.md`):

- React 19 + TypeScript + Vite 7 + Tailwind CSS 4. **Không dùng thư viện UI ngoài** — mọi control (nút, input, select, modal, popover…) tự viết, không thêm Ant Design/TanStack Query/Axios.
- Cấu trúc: `features/<tên>/{api,hooks,components,pages}` + `shared/{api,lib,ui,hooks}` (`doc/15` mục 7). Component **không** gọi thẳng `fetch`/Axios — chỉ qua hook → tầng `api` của feature → `shared/api`. Alias `@/` trỏ tới `src/`.
- Kiểu dữ liệu (`src/shared/lib/types.ts`) dùng mã trạng thái **DB/API** ở `doc/02-erd.md` mục 4.5, đủ **7 giá trị kể cả `CANCELLED`** (khớp `enums.StudyStatus` backend, từ 2026-11-12). Điều kiện của T10 vẫn còn [CHƯA CHỐT] ở `doc/03` mục 2.2 — Frontend chỉ ẩn/khóa nút.
- Quyền hiển thị nút: `src/shared/lib/auth.ts` là nguồn duy nhất, **được `src/shared/lib/auth.test.ts` khóa vào `doc/06b-ui-permission-spec.md` mục 1** — sửa một bên mà quên bên kia là test đỏ.
- Hai chế độ chạy: **`live` là mặc định** (gọi backend thật, từ 2026-12-09); `VITE_API_MODE=mock` chạy mock server trong trình duyệt. Riêng Vitest luôn dùng mock. Xem `Frontend/README.md`.
- Frontend **không phải lớp bảo vệ** quyền/điều kiện chuyển trạng thái — backend luôn phải kiểm tra lại, kể cả khi UI đã khóa nút.

## 5. Lệnh hay dùng

Chỉ ghi lệnh đã chạy thử được trong phiên làm việc gần nhất của dự án; lệnh đánh dấu "chưa kiểm chứng" là suy ra từ tài liệu, chưa tự chạy.

| Việc | Lệnh | Đã kiểm chứng? |
|---|---|---|
| Bật database (MySQL + Flyway) | `cd database && docker compose up -d` | [OK] (chạy thật trên MySQL 8.4.9, `database/README.md`) |
| Xem Flyway đã chạy gì | `docker compose logs flyway` (trong `database/`) | [OK] |
| Build + test backend (ArchUnit + Testcontainers) | `cd Backend && mvn verify` | [OK] (**907/907 test, BUILD SUCCESS**, 2026-12-26, Spring Boot 3.5.16 — **phải bật Docker Desktop trước**, nếu không mọi test DAO/controller đỏ với "Could not find a valid Docker environment") |
| Chạy backend (cần database đã bật) | `cd Backend && mvn spring-boot:run` | Chưa kiểm chứng trong phiên này — theo `Backend/README.md` |
| Chạy frontend (dev) | `cd Frontend && npm install && npm run dev` | [OK] — mặc định gọi backend thật ở `localhost:8081`; không có backend thì thêm `VITE_API_MODE=mock` |
| Build frontend | `cd Frontend && npm run build` | [OK] (2026-12-25: `tsc -b` và `vite build` không lỗi). [LƯU Ý] `Frontend/dist` có thể đang được `vite preview` phục vụ bản demo — chỉ cần kiểm biên dịch thì dùng `npx tsc -b` |
| Lint frontend | `cd Frontend && npx eslint src` | [OK] (2026-12-26, 0 lỗi, 38 cảnh báo) |
| Test frontend (vitest) | `cd Frontend && npm run test` | [OK] (2026-12-26, **1220/1220**) |
| Chạy giao diện không cần backend | `cd Frontend && VITE_API_MODE=mock npm run dev` | [OK] — dữ liệu nằm trong trình duyệt, chép theo seed |
| Thử phá cổng xem ảnh (sau khi sửa `viewer-gateway.conf`) | `RIS_USER=… RIS_PASSWORD=… python deploy/scripts/kiem-tra-cong-anh.py http://127.0.0.1:8091` | [OK] (2026-12-26, đúng hết ở máy và ở `mri.dtree.dev`) |
| Bật cả hệ thống bằng Docker (RIS + Orthanc + OHIF) | `docker compose -f deploy/compose/docker-compose.full.yml up -d --build` | [OK] — RIS ở `localhost:8090`; hướng dẫn đầy đủ: `HUONG_DAN_CHAY_TOAN_BO.md` |
| Kiểm thử giao diện E2E (Playwright, cần hệ thống đang chạy) | xem `Test_cases/README.md` | [OK] (2026-12-26, **140/140**, mock mode — tự bật dev server, không cần backend) |
| Kiểm workflow GitHub Actions trước khi push | `docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:latest` | [OK] (2026-12-25, không phát hiện lỗi) |
| Dựng + kiểm manifest staging/prod (không cần cụm) | `kubectl kustomize deploy/overlays/prod` (cần `deploy/overlays/prod/secrets/*.env`, tạo từ `.example`) | [OK] (2026-12-25, kubeconform strict 86/86 — `doc/19` mục 10) |
| Deploy staging/prod | `IMAGE_REGISTRY=ghcr.io/<owner> deploy/scripts/deploy.sh staging <tag>` | Chưa kiểm chứng trên cụm thật — `doc/19` mục 8.3 |
| Cập nhật trang demo `mri.dtree.dev` (cập nhật tay, merge `main` không tự lên) | `doc/19` mục 13.4 | [OK] (2026-12-26) |
| Xuất sơ đồ Mermaid (`.mmd` → `.png`) | `npx --yes @mermaid-js/mermaid-cli -i "doc/diagrams/<ten>.mmd" -o "doc/diagrams/<ten>.png" -b white -s 2` | [OK] (chạy được trong phiên tạo `doc/08-hl7-message-spec.md` và `doc/10-lien-ket-he-thong.md`, 2026-11-05 — môi trường trước đó từng báo không chạy được, xem `doc/02-erd.md` mục 0; **3 ảnh cũ (`02-erd`, `01-ranh-gioi-he-thong`, `05-state-machine`) vẫn chưa được xuất lại dù lệnh đã chạy được — cần ai đó làm, không tự ý xuất lại ảnh người khác chưa nhờ** |

## 6. Quy ước tài liệu

- Viết tiếng Việt, giữ nguyên thuật ngữ gốc (`ORM^O01`, MLLP, AE Title, Accession Number…).
- Trạng thái tài liệu: [NHÁP] nháp chưa xác nhận · [OK] nhóm đã xác nhận · [CHƯA] chưa viết. Đánh **[CHƯA CHỐT]** tại chỗ chưa chốt thay vì tự giả định, gom vào mục "Câu hỏi còn mở" cuối file.
- **Một thông tin một nguồn**: phạm vi → `01`; bảng/cột → `02`; trạng thái → `03`; quyền → `06`; DICOM tag → `07`; HL7 field → `08`; liên kết hệ thống → `10`; kiến trúc backend → `15`; buồng/giường → `17`; vận hành staging/production → `19`. File khác **tham chiếu**, không chép lại.
- Thêm một file `doc/*.md` thì thêm vào bảng ở mục 2. Lịch sử thay đổi nằm trong `git log`, không chép vào README.
- Sơ đồ: nguồn `.mmd` trong `doc/diagrams/`, xuất `.png` **cùng tên**. Riêng `00-readme-*` (sơ đồ ở đầu README) có nguồn là `.svg`. **Luôn bọc nhãn cạnh trong dấu ngoặc kép** (`"L-01"`, không phải `L-01` trần) — dự án đã gặp lỗi hiển thị vì thiếu bước này.
- Không dùng tên, mã bệnh nhân hay mã LSVV/`StudyInstanceUID` thật trong ví dụ — kể cả ví dụ minh họa trong tài liệu kỹ thuật.

## 7. Việc không được tự làm

- Trả lời thay nhóm các câu hỏi [CHƯA CHỐT] trong `doc/` — kể cả khi có vẻ "hợp lý". Gặp câu chưa trả lời: hỏi người dùng.
- Đổi stack đã chốt (React, Spring Boot, MySQL, Docker+K8s local, OHIF).
- Đưa dữ liệu bệnh nhân thật vào repo dưới bất kỳ hình thức nào.
- Mở thẳng Orthanc, OHIF hoặc dịch vụ AI ra Internet, kể cả tạm thời để demo: cả ba không có đăng nhập. Người dùng yêu cầu xem ảnh được trên web (2026-12-26) và việc đó đi qua cổng `/api/xem-anh`; sửa `deploy/docker/viewer-gateway.conf` thì phải chạy lại `deploy/scripts/kiem-tra-cong-anh.py`.
- Sửa bất kỳ file migration nào đã có trong `database/migrations/` (hiện tới `V17`) — Flyway so checksum, sửa là hỏng máy của người khác. Đổi schema thì thêm file số kế tiếp (`database/README.md`).

## 8. Trạng thái hiện tại

Cập nhật 2026-12-26. Số endpoint, số test đổi liên tục — đếm lại từ code khi cần con số chính xác.

| Có rồi | Chưa có |
|---|---|
| **Frontend:** nối API thật, đăng nhập, bốn route `/login`, `/worklist`, `/conflicts`, `/admin`; tạo/sửa ca, T2–T10, báo cáo, lâm sàng có phiên bản, lịch sử khám, tải ảnh lên PACS, in phiếu, dùng được trên màn hình nhỏ. Cổng quản trị `/admin`: audit log, tài khoản, danh mục, buồng/giường, giải phóng khóa ca | Giao diện cho một số tham số lọc; xem `Frontend/README.md` mục "Chưa làm" |
| **Backend:** toàn bộ RIS core, `/admin/**`, tải ảnh qua PACS, đối chiếu định danh, khóa lạc quan, ghi audit cả lần bị từ chối (403) và đăng nhập sai | Refresh token, thu hồi token ngay khi khóa tài khoản; các lỗi còn mở sau review 2026-12-25 |
| **`database/`:** MySQL 8.4 + Flyway `V1`–`V17`, 19 bảng, mã hóa at rest + bắt buộc TLS | — |
| **Deploy:** Docker Compose đầy đủ, `deploy/k8s` (cụm demo), `deploy/overlays/{staging,prod}`, `deploy/scripts` (`doc/19`) | `kubectl apply` trên cụm thật; chưa có cụm staging/production |
| **CI/CD:** 6 workflow, đã chạy trên GitHub | Bản workflow sửa ngày 2026-12-25 cần push lên mới chạy; `Deploy` cần cụm và secret |
| **AI:** `ai-panel/` (panel trong OHIF + `inference-server`) và `neuroview/` là phần nghiên cứu chạy trên máy cá nhân, nằm ngoài RIS core | Tích hợp AI chính thức vào luồng RIS vẫn [HOÃN] H-04 |
| Tài liệu `doc/01`–`19`, `openapi.yaml` v0.3 — đều ở mức nháp | Nhóm xác nhận các bản nháp; chưa file nào ở trạng thái [OK] |

Luôn kiểm tra `git status` / `git log` trước khi giả định trạng thái: nhiều người và nhiều agent cùng sửa repo này.
