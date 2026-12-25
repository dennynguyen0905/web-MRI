# VR-RIS PACS — Vận hành production (staging/prod)

Tài liệu con của `README.md`, nhánh nền tảng. Trả lời: muốn đưa hệ thống lên một cụm Kubernetes **thật** (staging/production) theo đúng quy trình thì cần gì, cấu hình nằm đâu, deploy/rollback thế nào, backup/khôi phục ra sao, và còn những gì **chưa chốt**.

| | |
|---|---|
| **Phiên bản** | 0.1 — [NHÁP], chờ nhóm xác nhận |
| **Ngày** | 2026-12-25 |
| **Quan hệ với `doc/14`** | `doc/14-devops-trien-khai.md` là nguồn cho **cụm demo Docker Desktop** (base `deploy/k8s`, quy ước đặt tên, Dockerfile). Tài liệu này **chỉ** nói phần thêm cho staging/prod (`deploy/overlays/`). Không chép lại `doc/14`. |
| **Nguyên tắc bảo mật gốc** | `doc/09-bao-mat-toan-ven-du-lieu.md` — tài liệu này áp dụng cụ thể, không thêm nguyên tắc mới. |

> **Giới hạn phải nhớ:** đây là đồ án, **không triển khai lâm sàng thật**. "Production" ở đây là cụm có cấu hình chuẩn vận hành, chạy **dữ liệu giả** (AGENTS.md mục 3). Mọi nguyên tắc bất biến vẫn áp dụng: Orthanc/OHIF không mở công khai, không dữ liệu bệnh nhân thật.

---

## 1. Cấu trúc

```
deploy/
  k8s/                 base = cụm demo Docker Desktop (doc/14) — KHÔNG sửa cho production
  overlays/
    hardened/          cấu hình production dùng chung (patch lên base) — không apply trực tiếp
    staging/           namespace vr-ris-staging + secret + host riêng
    prod/              namespace vr-ris + secret + host riêng + HPA
  docker/              backend / frontend / migrations Dockerfile + nginx
  scripts/
    deploy.sh          render → kiểm → apply → chờ rollout → smoke test → tự rollback
    smoke-test.sh      kiểm hệ thống thực sự phục vụ được (không cần tài khoản)
```

`kubectl apply -k deploy/k8s` của nhóm **giữ nguyên hành vi cũ**. Mọi khác biệt của production là patch trong `deploy/overlays/hardened`.

| Khác biệt | Cụm demo (`deploy/k8s`) | Staging/prod (`deploy/overlays`) |
|---|---|---|
| Cửa vào | Service `LoadBalancer` → `localhost:8080` | `Ingress` + TLS (cert-manager), Service `ClusterIP` |
| Secret | Giá trị giả commit sẵn (doc/14 mục 6.1) | Sinh từ `secrets/*.env` **không commit**; secret dev bị xoá khỏi manifest |
| Profile backend | `k8s` | `k8s,prod` (`application-prod.yml`) |
| Migration | Backend tự chạy Flyway | initContainer `db-migrate` (image `ris-migrations`), user có quyền DDL |
| User MySQL của backend | `ris` (ALL) | `ris_app` (chỉ DML) |
| Orthanc / OHIF | `LoadBalancer` localhost, Orthanc không xác thực | `ClusterIP`, Orthanc bật xác thực |
| Replica backend/frontend | 1 / 1 | 2 / 2 (+ HPA 2–4 cho backend ở prod) |
| NetworkPolicy, PDB, backup | Không | Có |

## 2. Yêu cầu cụm

| Thành phần | Vì sao cần | Không có thì |
|---|---|---|
| Kubernetes ≥ 1.27 | `CronJob.spec.timeZone` (backup) | Backup chạy theo giờ UTC, cần sửa `schedule` |
| ingress-nginx (`ingressClassName: nginx`, namespace `ingress-nginx`) | Cửa vào HTTPS, rate limit đăng nhập | Không truy cập được từ ngoài cụm |
| cert-manager + `ClusterIssuer` | Chứng chỉ TLS tự động | Phải tự tạo Secret `ris-frontend-tls` |
| CNI thực thi NetworkPolicy (Calico, Cilium…) | Chặn mạng giữa các pod | Policy vẫn tạo được nhưng **không chặn gì** (Docker Desktop, kind mặc định) |
| metrics-server | HPA của prod | HPA báo `unknown`, giữ 2 replica |
| StorageClass mặc định | PVC MySQL 20Gi, Orthanc 50Gi, backup 20Gi | Pod `Pending` |
| Prometheus (namespace `monitoring`) | Thu metrics | Mất metrics, hệ thống vẫn chạy |

Tên namespace `ingress-nginx` và `monitoring` được ghi cứng trong `deploy/overlays/hardened/networkpolicies.yaml`. Cụm dùng tên khác thì sửa ở đó.

## 3. Cấu hình và bí mật

### 3.1. Profile `prod` của backend

`Backend/src/main/resources/application-prod.yml`, bật bằng `SPRING_PROFILES_ACTIVE=k8s,prod`:

- Mọi giá trị bí mật **không có giá trị mặc định**: thiếu biến thì backend dừng ngay lúc khởi động (`Could not resolve placeholder`).
- `config/ProductionConfigGuard` + `rule/ProductionSecretPolicy` chặn trường hợp biến **có** đặt nhưng vẫn là giá trị dev/mẫu (`dev-only-secret…`, `ris_dev_pw`, chuỗi chứa `change-me`…), JWT secret dưới 48 byte, mật khẩu dưới 16 ký tự, hoặc CORS chứa `localhost`/`*`. Có unit test `ProductionSecretPolicyTest`, và **đã chạy thử trong image thật** (mục 10).
- Swagger UI và `/v3/api-docs` tắt; lỗi không trả stacktrace/thông điệp nội bộ; log SQL tắt.
- Actuator chạy trên cổng quản trị riêng **9091** (chỉ `health`, `prometheus`). nginx/Ingress chỉ chuyển cổng 8080, đồng thời nginx còn chặn `/api/v1/actuator/**` ở mọi profile.
- Tắt êm (`server.shutdown: graceful`, 45 giây), đi cùng `preStop` 10 giây và `terminationGracePeriodSeconds: 60`.
- Log JSON một dòng/sự kiện ra stdout (`logback-spring.xml`, `springProfile prod`).

### 3.2. Secret

Mỗi môi trường có hai file **không commit** (`.gitignore`), tạo từ file `.example` cùng thư mục:

| File | Khóa | Dùng bởi |
|---|---|---|
| `deploy/overlays/<env>/secrets/mysql.env` | `MYSQL_ROOT_PASSWORD` | MySQL (khởi tạo) |
| | `MYSQL_PASSWORD` | user `ris` (DDL): `db-migrate`, backup |
| | `MYSQL_APP_PASSWORD` | user `ris_app` (DML): backend |
| | `BACKUP_ENCRYPTION_KEY` | mã hóa file backup |
| `deploy/overlays/<env>/secrets/backend.env` | `APP_SECURITY_JWT_SECRET` | ký JWT (≥ 48 byte) |
| | `APP_PACS_USERNAME`, `APP_PACS_PASSWORD` | backend gọi Orthanc **và** Orthanc tạo đúng tài khoản này |

Sinh giá trị: `openssl rand -base64 36 | tr -d '/+='`. Không dùng dấu nháy, dấu cách hay `$` (script SQL khởi tạo và file `.env` không escape các ký tự này).

`secretGenerator` gắn hậu tố hash vào tên Secret. **Đổi mật khẩu** = sửa file `.env` rồi deploy lại: tên Secret đổi theo, Deployment tự rollout. Riêng mật khẩu MySQL còn phải đổi **trong MySQL** trước (`ALTER USER … IDENTIFIED BY …`), vì biến môi trường chỉ có tác dụng lúc khởi tạo volume.

`deploy.sh` từ chối deploy khi `secrets/*.env` hoặc manifest còn chuỗi `change-me`. CI chỉ dùng file `.example` để render/kiểm, không bao giờ deploy bằng chúng.

[LƯU Ý] Secret k8s vẫn chỉ là base64 (doc/09 mục 5.1). Lên mức cao hơn (Sealed Secrets, External Secrets + Vault/KMS) là **[CHƯA CHỐT]** (Q19-04).

### 3.3. [CHẶN] Tài khoản demo trong migration

`V7`/`V8` seed 7 tài khoản (`admin`, `bslamsang`, … mật khẩu `123456`, doc/12). Migration chạy ở mọi môi trường, nên **production cũng có các tài khoản này**. Không được sửa `V1…V7` (AGENTS.md mục 7), và thêm migration xoá tài khoản thì sẽ phá luồng demo của nhóm, nên việc này cần nhóm quyết định (Q19-01).

Trong lúc chờ:
- `smoke-test.sh` **cảnh báo** mỗi lần deploy nếu `admin/123456` còn đăng nhập được. Đặt `STRICT_DEMO=1` để biến cảnh báo thành lỗi.
- `mri.dtree.dev` đã đổi mật khẩu cả 7 tài khoản ngày 2026-12-26 (mục 13.4). Các máy và môi trường khác vẫn là `123456` sau khi seed.
- Ngay sau lần deploy đầu, ADMIN đặt lại mật khẩu (`POST /admin/users/{id}/reset-password`) cho cả 7 tài khoản, hoặc khoá chúng (`PATCH /admin/users/{id}`) qua màn quản lý người dùng. Tài khoản `admin` cũng phải đổi mật khẩu.

Cũng vì lý do này, **dữ liệu bệnh nhân giả** (`V7`, `V13`, `V14`, `V16`, `V17`) có mặt ở production. Tách "migration schema" khỏi "seed demo" là **[CHƯA CHỐT]** (Q19-02, cùng câu đang mở ở `application-k8s.yml`).

## 4. Bảo mật mạng và runtime

### 4.1. Ingress

`deploy/overlays/hardened/ingress.yaml` tạo hai Ingress cùng host:
- `ris-frontend` (`/`): ép HTTPS, body 2g, tắt buffer, timeout 600 giây (khớp luồng tải ảnh DICOM).
- `ris-login-ratelimit` (`/api/v1/auth/login`, Exact): 10 request/phút/IP, chống dò mật khẩu.

Host và ClusterIssuer đặt ở `deploy/overlays/<env>/patches/ingress.yaml`. CORS (`APP_CORS_ALLOWED_ORIGINS`) đặt ở `patches/backend-config.yaml` và phải khớp host.

### 4.2. NetworkPolicy

Mặc định chặn hết, cả chiều vào lẫn chiều ra. Chỉ mở đúng các đường sau: ingress-nginx → frontend:80 → backend:8080 → mysql:3306 / orthanc:8042; monitoring → backend:9091; backup → mysql; DNS cho mọi pod. Probe của kubelet và `kubectl port-forward` đi từ node nên các CNI phổ biến đều cho qua.

### 4.3. Header và CSP

`deploy/docker/frontend.security-headers.inc.template`, include ở **từng** `location`, vì nginx bỏ `add_header` của cấp trên khi location tự khai báo header riêng:

- CSP: `script-src 'self'`; `style-src` có `'unsafe-inline'` cho phiếu in (iframe ẩn); Google Fonts; `connect-src 'self'` cộng thêm `CSP_CONNECT_EXTRA` (cụm demo cho NeuroView `127.0.0.1:8899`, prod để rỗng); `frame-ancestors 'self'`.
- `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`. HSTS chỉ gửi khi `X-Forwarded-Proto: https`.
- **Không** đặt `Cross-Origin-Opener-Policy`: RIS cần `window.opener` để nhận postMessage từ AI Panel OHIF (`viewerApi.ts`).
- Cache: `index.html` dùng `no-cache`; `/assets/*` (tên có hash) dùng `immutable` 1 năm; bật gzip; `server_tokens off`.

Đã chạy app thật trong Chrome headless dưới CSP này: trang đăng nhập hiển thị, không có vi phạm CSP nào (mục 10).

### 4.4. [CHẶN] Orthanc, OHIF và nút "Xem ảnh"

- Orthanc: Service `ClusterIP`, **bật xác thực**. Tài khoản lấy từ `backend-secret`; biến `ORTHANC__*` ghi đè `orthanc.json` (đã kiểm: không xác thực → 401, có xác thực → 200). Probe đổi sang `tcpSocket` vì `/system` đòi xác thực.
- OHIF: Service `ClusterIP`.
- **Hệ quả:** nút "Xem ảnh" (IN-19/IN-23) **không dùng được** cho người dùng production. OHIF là SPA gọi DICOMweb thẳng từ trình duyệt, mà nguyên tắc bất biến chỉ cho mở OHIF/Orthanc "sau khi đã đăng nhập RIS". Backend nay đã cấp cookie xem ảnh riêng và có `GET /viewer-access` để proxy hỏi; Docker Compose và `mri.dtree.dev` đang chạy bằng cách đó (`07-pacs-dicom.md` mục 6.5). Overlay staging/prod **chưa** có thành phần tương đương `viewer-gateway.conf`: cần thêm một Deployment nginx sau Ingress (Q19-03). Trong lúc chờ, nhân viên nội bộ xem ảnh qua port-forward (mục 8.4).
- Cổng DICOM 4242 cho máy chụp thật: chưa mở ra ngoài cụm. Cần một Service nội bộ riêng (LoadBalancer internal/NodePort sau firewall VLAN máy chụp) và thay `DicomAlwaysAllowStore` bằng danh sách AE Title được phép (Q19-05, liên quan P-02).

### 4.5. Runtime container

| | backend | frontend | migrations | backup |
|---|---|---|---|---|
| Non-root | uid 10001 (Dockerfile dùng uid số) | master root, worker nginx | uid 10001 | uid 999 |
| Root filesystem chỉ đọc | Có (`/tmp` 6Gi, `/app/logs` emptyDir) | Không (envsubst ghi `conf.d`) | Không | Có |
| Capability | drop ALL | drop ALL + CHOWN, SETGID, SETUID, NET_BIND_SERVICE, DAC_OVERRIDE | drop ALL | drop ALL |
| seccomp `RuntimeDefault`, không token ServiceAccount | Có | Có | (theo pod) | Có |

JVM: `-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError` (trong Dockerfile).

## 5. Cơ sở dữ liệu

### 5.1. Migration

initContainer `db-migrate` (image `ris-migrations` = `flyway/flyway:11` + `database/migrations`, chỉ giữ driver MariaDB) chạy `flyway migrate` bằng user `ris` **trước** khi container backend lên. Hai replica cùng chạy thì Flyway tự khoá. Migration lỗi → pod không Ready → rollout dừng, bản cũ vẫn phục vụ. Backend ở profile prod để `spring.flyway.enabled=false`.

### 5.2. User `ris_app`

`deploy/overlays/hardened/mysql-app-user.yaml` (script initdb) tạo `ris_app` với quyền `SELECT, INSERT, UPDATE, DELETE` trên `vr_ris`, kèm `REQUIRE SSL`. Script **chỉ chạy khi PVC còn rỗng**. Cụm đã có dữ liệu từ trước thì chạy tay:

```sql
CREATE USER IF NOT EXISTS 'ris_app'@'%' IDENTIFIED BY '<MYSQL_APP_PASSWORD>' REQUIRE SSL;
GRANT SELECT, INSERT, UPDATE, DELETE ON `vr_ris`.* TO 'ris_app'@'%';
```

Đã kiểm `ris_app` đủ quyền cho nghiệp vụ (đăng nhập, worklist, đếm trạng thái, tạo/sửa bệnh nhân, audit log) trên MySQL 8.4 thật (mục 10). **Chưa** chạy hết mọi endpoint. Gặp lỗi `command denied` thì xem lại danh sách quyền.

### 5.3. Quy tắc migration không phá ngược

Rollback chỉ lùi **code** (Deployment); schema đã migrate thì **không** lùi. Vì vậy mỗi migration phải chạy được với cả bản code trước nó (expand/contract):
- Thêm cột: cho phép NULL hoặc có DEFAULT. Code mới ghi cột đó, code cũ bỏ qua.
- Đổi tên/xoá cột: tách làm 2 release. Release 1 thêm cột mới và ghi cả hai cột; release 2, sau khi chắc không cần rollback, mới xoá cột cũ.
- Không sửa migration đã phát hành (AGENTS.md mục 7).

## 6. Quan sát hệ thống

| | Ở đâu | Ghi chú |
|---|---|---|
| Log | stdout JSON (`@timestamp`, `level`, `logger_name`, `message`, `service`) | Gom bằng Loki/ELK/Cloud Logging [CHƯA CHỐT]. **Không** log tham số SQL hay dữ liệu bệnh nhân. Log lỗi trình duyệt (`clientlog`) cũng ra stdout. |
| Metrics | `:9091/actuator/prometheus` (JVM, HTTP, Hikari, tag `application=ris-backend`), annotation `prometheus.io/*` trên pod | Prometheus ở namespace `monitoring` |
| Health | `:9091/actuator/health/{liveness,readiness}`; frontend `/healthz` | startupProbe tối đa 3 phút |
| Audit | Bảng `audit_log` (doc/09) | Được backup cùng DB |

Cảnh báo đề xuất ([CHƯA CHỐT] Q19-06, chưa có rule nào được deploy):
- Tỉ lệ 5xx trên 1% trong 5 phút (`http_server_requests_seconds_count{status=~"5.."}`).
- p95 độ trễ trên 2 giây.
- Hikari `pending` lớn hơn 0 kéo dài.
- Pod restart nhiều hơn 3 lần/giờ.
- CronJob `mysql-backup` thất bại.
- PVC đầy trên 80%.

## 7. Backup và khôi phục

### 7.1. Backup

CronJob `mysql-backup` chạy 01:30 giờ Việt Nam mỗi ngày: `mysqldump --single-transaction` → gzip → `openssl enc -aes-256-cbc -pbkdf2` → PVC `mysql-backup`, kèm file `.sha256`, giữ 14 ngày. Mỗi bản được **giải mã thử ngay** và kiểm dòng `Dump completed`; backup hỏng làm Job thất bại.

Chạy backup ngay:
```bash
kubectl -n vr-ris create job --from=cronjob/mysql-backup backup-tay-$(date +%s)
```

### 7.2. Khôi phục (đã chạy thử, mục 10)

```bash
NS=vr-ris
# 1. Dừng ghi: hạ backend về 0 (prod: tạm xoá HPA hoặc đặt minReplicas 0 trước).
kubectl -n $NS scale deploy/ris-backend --replicas=0
# 2. Pod tạm gắn PVC backup, chọn file, kiểm checksum, giải mã và nạp lại.
kubectl -n $NS run restore --rm -it --image=mysql:8.4 --restart=Never \
  --overrides='{"spec":{"securityContext":{"runAsUser":999,"fsGroup":999},"volumes":[{"name":"b","persistentVolumeClaim":{"claimName":"mysql-backup"}}],"containers":[{"name":"restore","image":"mysql:8.4","stdin":true,"tty":true,"command":["bash"],"volumeMounts":[{"name":"b","mountPath":"/backup"}]}]}}'
#   (trong pod)
#   cd /backup && ls -lt && sha256sum -c vr_ris-<TS>.sql.gz.enc.sha256
#   read -s K   # dán BACKUP_ENCRYPTION_KEY
#   read -s P   # dán MYSQL_ROOT_PASSWORD
#   K=$K openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:K -in vr_ris-<TS>.sql.gz.enc \
#     | gunzip | mysql -h mysql --ssl-mode=REQUIRED -uroot -p"$P"
# 3. Bật lại backend; kiểm bằng smoke test.
kubectl -n $NS scale deploy/ris-backend --replicas=2
```

Bản dump có `--databases` (gồm `CREATE DATABASE`/`USE`) và ghi đè từng bảng. Nên **thử khôi phục mỗi tháng một lần** sang namespace staging, ghi kết quả vào mục 10.

### 7.3. [CHƯA CHỐT] Bản sao ngoài cụm

PVC backup nằm **cùng cụm** với MySQL: chống được lỗi logic (xoá nhầm, migration hỏng), nhưng **không** chống được mất cụm. Cần thêm bước chép ra object storage (S3/GCS/MinIO) (Q19-07). Khoá `BACKUP_ENCRYPTION_KEY` phải lưu thêm một bản ngoài cụm (két mật khẩu của nhóm). Ảnh DICOM trong PVC Orthanc **chưa có backup** (Q19-08).

## 8. Quy trình phát hành

### 8.1. Pipeline

```
PR      : Backend CI (mvn verify) · Frontend CI (eslint, vitest, build, E2E) · Build images (build + Trivy)
          · Deploy config validate (kustomize + kubeconform + nginx -t + shellcheck) · Security (gitleaks, trivy fs)
merge   : Build images → push ghcr.io/<owner>/{ris-backend,ris-frontend,ris-migrations}:sha-<commit>
main      → Deploy (staging, tự động nếu vars.DEPLOY_ENABLED=true) → smoke test → tự rollback nếu hỏng
tag vX.Y.Z: push image :vX.Y.Z + GitHub Release
tay     : Deploy (prod, tag cụ thể) → chờ người duyệt (Environment "production") → smoke test → rollback nếu hỏng
```

Image bị chặn nếu Trivy thấy CVE **CRITICAL đã có bản vá**, trừ các mục ghi trong `.trivyignore` (có hạn). Các action của bên thứ ba có quyền cao (`trivy-action`, `setup-kubectl`) **ghim theo SHA**, không theo tag: tháng 3/2026 tag của `trivy-action` từng bị chiếm để cài mã độc (GHSA-69fq-xp46-6x23), và sau đó tag cũ bị gỡ làm CI đỏ. Dependabot đã tắt từ 2026-12-25 (mở quá nhiều PR so với nhu cầu của đồ án): nâng phụ thuộc bằng tay khi cần, ví dụ khi Trivy báo CVE. Khi nâng Playwright thì nâng cùng bản trình duyệt ghim trong `frontend-ci.yml`.

Quy tắc của pipeline (từ 2026-12-25):
- **Mọi PR đều chạy đủ check**, không lọc theo thư mục. Check bắt buộc mà workflow bị lọc thì GitHub treo mãi ở "Expected — Waiting for status to be reported".
- `Deploy` chỉ chạy từ `main`, và chỉ nhận commit **đã nằm trên `main`**; tag phải đúng dạng `sha-<7 ký tự>` hoặc `vX.Y.Z`.
- `deploy.sh` ghi lại revision trước khi áp manifest và lùi về **đúng revision đó** khi rollout hoặc smoke test hỏng; Deployment không đổi thì không bị lùi nhầm.
- CI chạy Node 22 và JDK 21. Test xanh trên bản khác chưa chắc xanh ở đây.

### 8.2. Thiết lập một lần trên GitHub — [THỦ CÔNG], chưa làm

Không thể cấu hình bằng file trong repo, cần người có quyền admin repo làm:
1. **Branch protection `main`:** bắt buộc PR, ít nhất 1 review, bắt buộc các check `Backend CI / verify`, `Frontend CI / verify`, `Build Docker images`, `Deploy config validate`, `Security / gitleaks` xanh; cấm push thẳng và force-push.
2. **Environments** `staging` và `production` (production: Required reviewers). Mỗi environment có secret `KUBE_CONFIG`, `MYSQL_ENV`, `BACKEND_ENV`, var `SMOKE_URL`. `KUBE_CONFIG` dùng ServiceAccount chỉ có quyền trong namespace của môi trường đó, không dùng quyền cluster-admin.
3. Repo variable `DEPLOY_ENABLED=true` khi đã có cụm.
4. **Kéo image GHCR:** package mặc định là private. Hoặc đặt public (image không chứa bí mật), hoặc tạo Secret `ghcr-pull` (`docker-registry`) trong namespace rồi thêm `imagePullSecrets` vào ServiceAccount `default`.

### 8.3. Deploy và rollback bằng tay

```bash
export IMAGE_REGISTRY=ghcr.io/<owner>
deploy/scripts/deploy.sh staging sha-abc1234          # tag bất biến, không dùng latest
DRY_RUN=1 deploy/scripts/deploy.sh prod v1.2.0         # chỉ render + kiểm phía server
SMOKE_URL=https://ris.benhvien.local deploy/scripts/deploy.sh prod v1.2.0   # hỏi xác nhận "prod"
```

Rollback nhanh khi phát hiện lỗi **sau** deploy (code; schema không lùi, mục 5.3):
```bash
kubectl -n vr-ris rollout undo deployment/ris-backend
kubectl -n vr-ris rollout undo deployment/ris-frontend
# hoặc deploy lại đúng tag cũ:  deploy/scripts/deploy.sh prod v1.1.0
```

### 8.4. Xem ảnh nội bộ trong lúc chờ Q19-03

```bash
kubectl -n vr-ris port-forward svc/ohif-viewer 8043:8043
kubectl -n vr-ris port-forward svc/orthanc 8042:8042   # trình duyệt sẽ hỏi tài khoản PACS
```

## 9. Chuỗi cung ứng

- **Spring Boot 3.3.4 → 3.5.16** (springdoc 2.5.0 → 2.8.17): 3.3.x đã hết hỗ trợ OSS; Trivy báo 13 CVE CRITICAL trong image backend, trong đó có Tomcat CVE-2025-24813 (RCE). Sau khi nâng, `mvn verify` vẫn xanh 639/639.
- **Tomcat ghi đè lên 10.1.63** (`tomcat.version` trong `pom.xml`): Boot 3.5.16 quản lý Tomcat 10.1.55, bản này còn 6 CVE CRITICAL đã có bản vá trong cùng nhánh 10.1.
- **[CHẶN] 3 CVE CRITICAL còn lại của `spring-webmvc` 6.2.19** (CVE-2026-47884 RCE, -47890, -59313): bản vá chỉ có ở Spring Framework 7.0.9, tức **Spring Boot 4**, là đổi major của stack đã chốt (Q19-10). Đã đưa vào `.trivyignore` kèm **hạn 2027-02-28**: quá hạn mà nhóm chưa quyết thì Trivy làm build đỏ trở lại. Giảm thiểu trong lúc chờ: backend chỉ nhận request qua nginx/Ingress + JWT, NetworkPolicy chặn các đường khác.
- **nginx 1.27 → 1.30** (frontend, `gateway` của Compose): 1.27 còn 3 CVE CRITICAL.
- **Image migrations:** bỏ driver và Netty không dùng (CVE-2026-75595); migration vẫn chạy đủ 17 file.
- `.gitleaks.toml`: chỉ allowlist đúng chuỗi ví dụ công khai `curl -u orthanc:orthanc`. Quét toàn bộ lịch sử git: không còn phát hiện nào.

## 10. Đã kiểm chứng / chưa kiểm chứng

| Việc | Trạng thái |
|---|---|
| `mvn verify` sau mọi thay đổi backend (kể cả Spring Boot 3.5.16) | [OK] 885/885, BUILD SUCCESS (2026-12-25) |
| `kubectl kustomize` base + staging + prod; kubeconform `-strict` (k8s 1.30) | [OK] 86/86 resource hợp lệ |
| Không còn secret dev trong manifest staging/prod | [OK] |
| nginx: header, CSP, cache, gzip, `/healthz`, chặn actuator, HSTS theo `X-Forwarded-Proto`; `nginx -t` trên 1.30 | [OK] chạy container thật |
| App chạy dưới CSP trong Chrome headless | [OK] không vi phạm CSP |
| nginx chạy với capability tối thiểu như patch | [OK] |
| Script tạo `ris_app` (cả chế độ source và execute) trên mysql:8.4 | [OK] quyền đúng, `REQUIRE SSL` |
| Image migrations chạy bằng uid 10001 qua TLS; chạy lại idempotent | [OK] 17 migration |
| Backend image, profile `k8s,prod`, uid 10001, root FS chỉ đọc, drop ALL: probe 9091, Prometheus, actuator/Swagger 404 ở 8080, login 401/200, tạo/sửa bệnh nhân + audit bằng `ris_app` | [OK] |
| Guard: JWT dev → dừng; thiếu `APP_PACS_PASSWORD` → dừng | [OK] trong image thật |
| Orthanc: env ghi đè `orthanc.json`, không auth → 401, có auth → 200 | [OK] |
| Backup mã hoá → khôi phục sang MySQL mới, so số dòng | [OK] khớp hoàn toàn |
| `smoke-test.sh` end-to-end: nginx frontend → backend `k8s,prod` (cổng 8080 lấy từ profile, không ghi đè) → MySQL `ris_app` | [OK] ĐẠT; cảnh báo tài khoản demo đúng như mục 3.3 |
| `deploy.sh`: chặn `change-me` trong secret/manifest, chặn tag `latest`, render image theo tag | [OK] với kubeconfig giả; các bước apply/rollout/rollback [KHÔNG] chưa có cụm |
| Trivy CRITICAL (đã có bản vá): `ris-migrations` 0, `nginx:1.30-alpine` 0, `ris-backend` 3 (`spring-webmvc`, đã ghi `.trivyignore` có hạn — mục 9) | [OK] quét trên máy 2026-12-25 |
| `kubectl apply` lên cụm thật (Ingress, cert-manager, NetworkPolicy, HPA, CronJob) | [KHÔNG] chưa có cụm |
| Workflow GitHub Actions chạy trên GitHub | [OK] Đã chạy trên GitHub ngày 2026-12-25 với commit `ef55461` (nhánh `Linh`, PR #33): Backend CI, Frontend CI (gồm E2E), Build Docker images, Deploy config validate và Security đều xanh ở cả hai sự kiện `push` và `pull_request`. **Chưa chạy:** `Deploy`, và bước push GHCR (chỉ chạy khi vào `main` hoặc tag) |
| Mọi endpoint với quyền `ris_app` | [KHÔNG] mới kiểm luồng chính |
| Stack tự cập nhật `docker-compose.live.yml` (mục 13): cập nhật khi có image mới, tự quay về khi bản mới hỏng, không lặp lại bản lỗi | [OK] chạy thử với registry local 2026-12-25; [KHÔNG] chưa chạy với GHCR thật (chưa có image nào trên GHCR) |

## 11. Sự cố thường gặp

| Triệu chứng | Nguyên nhân hay gặp | Xử lý |
|---|---|---|
| Pod backend `Init:CrashLoopBackOff` | `db-migrate` lỗi (sai mật khẩu `ris`, migration hỏng) | `kubectl -n vr-ris logs deploy/ris-backend -c db-migrate` |
| Backend `CrashLoopBackOff`, log `Cau hinh production khong an toan` | Secret còn giá trị dev/mẫu, CORS có localhost | Sửa `secrets/*.env` / `patches/backend-config.yaml` rồi deploy lại |
| Log `Could not resolve placeholder 'X'` | Thiếu biến bắt buộc của profile prod | Thêm khoá vào `secrets/backend.env` |
| Backend lỗi `Access denied for user 'ris_app'` | Volume MySQL có từ trước nên script initdb không chạy | Chạy SQL ở mục 5.2 |
| `command denied to user 'ris_app'` | Thiếu quyền cho một thao tác | Ghi lại thao tác, bổ sung GRANT, cập nhật mục 5.2 |
| Upload ảnh lỗi 401 từ PACS | `APP_PACS_*` lệch với tài khoản Orthanc | Cả hai cùng đọc `backend-secret`; restart `statefulset/orthanc` sau khi đổi |
| Ingress 413 khi tải ảnh | Thiếu annotation `proxy-body-size` | Kiểm `kubectl describe ingress ris-frontend` |
| Mọi pod không gọi được nhau | NetworkPolicy chặn: namespace của ingress/monitoring khác tên | Sửa `namespaceSelector` trong `networkpolicies.yaml` |
| `deploy.sh` thoát mã 3 | Còn `change-me` | Sửa host/ClusterIssuer/CORS/secret |

## 12. Câu hỏi còn mở

| # | Câu hỏi | Chặn |
|---|---|---|
| Q19-01 | Xử lý 7 tài khoản demo `123456` ở production thế nào: migration riêng cho prod, script sau deploy, hay bắt đổi mật khẩu lần đầu? (mục 3.3) | **Chặn** go-live |
| Q19-02 | Tách seed dữ liệu giả khỏi migration schema cho production? (mục 3.3; câu mở ở `application-k8s.yml`) | Không chặn kỹ thuật |
| Q19-03 | Đưa cổng xem ảnh của Compose (`07` mục 6.5) lên overlay staging/prod, hay chấp nhận chỉ xem nội bộ? (mục 4.4; P-09/S-15) | **Chặn** "Xem ảnh" trên k8s |
| Q19-04 | Nâng quản lý secret lên Sealed Secrets / External Secrets? (mục 3.2) | Không |
| Q19-05 | Mở cổng DICOM 4242 cho máy chụp: Service nội bộ nào, AE Title nào được phép? (mục 4.4; P-02) | Nhận ảnh từ máy chụp thật |
| Q19-06 | Gom log/metrics bằng gì, cảnh báo gửi về đâu? (mục 6) | Không |
| Q19-07 | Bản sao backup ngoài cụm: lưu ở đâu, giữ bao lâu? (mục 7.3) | Khuyến nghị trước go-live |
| Q19-08 | Backup ảnh DICOM trong Orthanc? (mục 7.3) | Không |
| Q19-09 | Domain thật, ClusterIssuer và nhà cung cấp cụm cho staging/prod? (mục 2, 4.1) | **Chặn** deploy |
| Q19-10 | Lên Spring Boot 4 (Spring Framework 7) để vá 3 CVE CRITICAL của `spring-webmvc`, hay chấp nhận rủi ro có thời hạn? Hạn trong `.trivyignore`: 2027-02-28 (mục 9) | **Chặn** go-live theo chuẩn |

## 13. Subdomain demo tự cập nhật trên máy cá nhân

Dành cho bản demo công khai chạy trên máy một thành viên qua Cloudflare Tunnel (ví dụ `mri.dtree.dev`). Đây **không** phải staging/production: không có cụm, không HA, máy tắt là site tắt.

> **Hiện trạng (2026-12-26): `mri.dtree.dev` chưa dùng stack tự cập nhật của mục 13.1–13.3**, mà chạy theo mục 13.4 và phải cập nhật bằng tay. Merge vào `main` **không** tự lên trang này.

### 13.1 Cách hoạt động

```
merge vào main → CI (test, Trivy) xanh → build-images.yml đẩy ghcr.io/<owner>/ris-{backend,frontend}:main
                                                     │  (máy tự kéo về - không có đường nào từ GitHub vào máy)
máy cá nhân: service "updater" kiểm 5 phút/lần ──────┘
  → image khác image đang chạy: thay backend (đợi healthy) rồi thay frontend
  → bản mới không lên được: quay về image đang chạy trước đó, ghi nhớ bản lỗi, chờ CI đẩy bản sửa
cloudflared → 127.0.0.1:5374 (nginx frontend, có CSP/HSTS…) → backend → MySQL/Orthanc sẵn có trên máy
```

- File: `deploy/compose/docker-compose.live.yml`, biến môi trường ở `deploy/compose/.env.live` (tạo từ `.env.live.example`, **không commit**).
- Backend tự chạy Flyway bằng migration đóng gói trong chính image, nên schema luôn đi cùng phiên bản code. Stack dùng **chung** MySQL (cổng 3308) và Orthanc (cổng 8042) với môi trường dev trên máy: bản mới trên `main` có migration mới thì database dev cũng được nâng theo.
- Đã cứng hoá giống overlay production: user thường, root FS chỉ đọc, bỏ mọi capability, cổng chỉ bind `127.0.0.1`, Swagger tắt, JWT secret bắt buộc phải đặt riêng.
- Tag `main` là tag động, chỉ chấp nhận cho bản demo này. Staging/production vẫn dùng tag bất biến qua `deploy.sh` (mục 8).

### 13.2 Bật lần đầu

1. Merge các thay đổi CI/CD vào `main` và chờ `build-images.yml` xanh, để GHCR có image `:main`.
2. Nếu package GHCR là private: tạo token GitHub (classic) chỉ quyền `read:packages`, điền `GHCR_USER`/`GHCR_TOKEN` trong `.env.live`. Package public thì bỏ trống.
3. `cp deploy/compose/.env.live.example deploy/compose/.env.live`, đặt `APP_SECURITY_JWT_SECRET` (`openssl rand -base64 64 | tr -d '/+=\n'`) và `MYSQL_PASSWORD` đúng với MySQL dev.
4. `docker compose --env-file deploy/compose/.env.live -f deploy/compose/docker-compose.live.yml up -d`
5. Kiểm: `deploy/scripts/smoke-test.sh http://127.0.0.1:5374`
6. Đổi `~/.cloudflared/config.yml`: `service: http://127.0.0.1:5374` (thay cho `vite preview` 5373), rồi khởi động lại cloudflared. Sau đó có thể tắt `vite preview` và container `vr-ris-full-backend-1` (cổng 8091) nếu không còn dùng.

### 13.3 Theo dõi và xử lý

| Việc | Lệnh |
|---|---|
| Xem nhật ký tự cập nhật | `docker logs -f vr-ris-live-updater-1` |
| Backend mới không lên | `docker logs vr-ris-live-backend-1` - updater đã tự quay về bản cũ |
| Cập nhật ngay, không chờ 5 phút | `docker restart vr-ris-live-updater-1` (kiểm lại sau 1 chu kỳ) |
| Tạm dừng tự cập nhật | `docker stop vr-ris-live-updater-1` |
| Ghim một phiên bản | Đặt `IMAGE_TAG=sha-<commit>` trong `.env.live`, chạy lại lệnh `up -d` |

Giới hạn đã biết:
- Lúc thay backend, site gián đoạn vài giây (chỉ 1 container). Bản hỏng làm site gián đoạn khoảng 10 giây trước khi quay về.
- Bản lỗi được nhớ trong bộ nhớ của updater; khởi động lại updater thì nó thử lại bản lỗi một lần (rồi lại tự quay về).
- Stack này chưa có cổng xem ảnh (`07` mục 6.5): link "Xem ảnh" trỏ OHIF ở `localhost`, chỉ mở được trên chính máy chạy stack. Chuyển `mri.dtree.dev` sang đây thì mất xem ảnh từ xa cho tới khi thêm service `gateway`.

### 13.4 Cách `mri.dtree.dev` đang chạy

```
cloudflared → 127.0.0.1:5373 (`vite preview`, phục vụ Frontend/dist) → /api → 127.0.0.1:8091 (service gateway)
  /api/v1       → service backend → MySQL 3308 / Orthanc
  /api/xem-anh  → OHIF, Orthanc, dịch vụ AI 127.0.0.1:8050 — chỉ khi đã đăng nhập và mở ca từ RIS
Tất cả service nằm trong docker-compose.full.yml.
```

**Cập nhật bằng tay** (chạy ở gốc repo, sau khi test hai bên xanh):

1. Giữ bản cũ để quay lại: `docker tag vr-ris-full-backend:latest vr-ris-full-backend:truoc`, chép `Frontend/dist` ra chỗ khác.
2. `docker compose -f deploy/compose/docker-compose.full.yml build backend`
3. `docker compose -f deploy/compose/docker-compose.full.yml up -d --no-deps --no-build backend` — `--no-deps` để không đụng MySQL; API gián đoạn khoảng 8 giây. Sửa cổng xem ảnh hoặc cấu hình OHIF thì thêm `gateway ohif-viewer` và `--force-recreate`, rồi chạy `deploy/scripts/kiem-tra-cong-anh.py https://mri.dtree.dev`. Backend tự chạy Flyway nếu có migration mới.
4. `cd Frontend && npm install && npm run build` — `vite preview` đọc thẳng `dist` từ ổ đĩa, không cần khởi động lại. Thay backend trước, giao diện sau: giao diện mới có thể gọi tham số API mà backend cũ chưa có.
5. Mở trang, đăng nhập, thử một bộ lọc.

**Khóa ký JWT riêng.** `deploy/compose/.env.full` (không commit, mẫu `.env.full.example`) chứa `APP_SECURITY_JWT_SECRET`; service `backend` tự đọc nếu có file. Máy phục vụ ra Internet **bắt buộc** có file này: khóa mặc định trong `application.yml` nằm trong repo công khai, ai đọc được cũng ký được token `ADMIN`. Đổi khóa là mọi phiên đăng nhập hết hiệu lực.

**Mật khẩu tài khoản.** 7 tài khoản seed đã đổi mật khẩu ngày 2026-12-26 qua `POST /admin/users/{id}/reset-password`; mật khẩu mới do người giữ máy quản lý, không ghi vào repo. Database này dùng chung với môi trường dev trên cùng máy, nên đăng nhập ở `localhost:5173`/`8090` của máy đó cũng dùng mật khẩu mới. Dựng lại database từ migration thì mật khẩu trở về `123456`: phải đổi lại trước khi mở trang.

**NeuroView (thẻ "Sức khỏe hệ thống" ở `/admin`).** Chạy riêng trên máy, bật bằng `neuroview\run.bat`, chỉ lắng nghe `127.0.0.1:8899`; khởi động lại máy thì phải bật lại, không bật thì thẻ báo OFFLINE. Trang mở bằng `https` nên trình duyệt chặn gọi thẳng `http://…:8899`; giao diện hỏi `GET /admin/neuroview/status`, backend hỏi hộ qua `APP_NEUROVIEW_BASE_URL`. **Không** đưa cổng 8899 vào tunnel: dịch vụ không có đăng nhập và cho duyệt thư mục trên máy. Vì vậy nạp ảnh từ thư mục máy chủ qua NeuroView chỉ dùng được khi mở RIS ngay trên máy đó.

**Dịch vụ AI (tab AI trong trình xem ảnh).** Chạy riêng trên máy, bật bằng `ai-panel\inference-server\run.ps1`, chỉ lắng nghe `127.0.0.1:8050`. Khởi động lại máy thì phải bật lại; không bật thì tab AI báo dịch vụ chưa chạy, phần xem ảnh vẫn dùng bình thường. Tên miền ngoài gọi qua `/api/xem-anh/ai`, chỉ ba đường `analysis`, `mask`, `eligibility` của ca đã mở.

**Còn mở:** Swagger UI và OpenAPI JSON vẫn truy cập được qua trang công khai (stack 13.1 thì tắt).
