# 18 — Độ phủ test & SonarQube

Trạng thái: [NHÁP] — dựng 2026-12-12, chưa nhóm xác nhận.

Tài liệu này nói **cách đo** chất lượng test, không nói nên test cái gì. Phạm vi test và
tiêu chí nghiệm thu nằm ở `doc/01-scope.md`; kế hoạch kiểm thử ở `Test_cases/00-test-plan.md`.

## 1. Công cụ nào cho phần nào

| Phần | Công cụ đo độ phủ | Vì sao |
|---|---|---|
| `Backend/` | **JaCoCo** (`jacoco-maven-plugin`) | JaCoCo là công cụ của **Java**, chạy bằng agent gắn vào JVM |
| `Frontend/` | **Vitest + provider `v8`** | JaCoCo **không dùng được** cho TypeScript |
| Cả hai | **SonarQube** | Đọc lại báo cáo của hai công cụ trên, không tự chạy test |

Nói gọn: hỏi "JaCoCo cho BE hay FE" thì câu trả lời là **chỉ BE**.

## 2. Chạy thế nào

```bash
# Backend — CẦN DOCKER (xem mục 4)
cd Backend && mvn clean verify
#   -> target/site/jacoco/index.html   (bảng cho người đọc)
#   -> target/site/jacoco/jacoco.xml   (cho SonarQube)

# Frontend — không cần gì thêm
cd Frontend && npm run test:coverage
#   -> coverage/index.html
#   -> coverage/lcov.info              (cho SonarQube)
```

CI đã chạy sẵn cả hai và lưu báo cáo thành artifact (`jacoco-report`, `frontend-coverage`).

### SonarQube

Cần một máy chủ SonarQube đang chạy. Dựng thử:

```bash
docker run -d --name sonarqube -p 9000:9000 sonarqube:community
# mở http://localhost:9000 — mặc định admin/admin, đổi mật khẩu rồi tạo token
# ở My Account -> Security
```

Quét **riêng Backend** (gọn nhất, dùng luôn Maven):

```bash
cd Backend
mvn clean verify sonar:sonar \
    -Dsonar.host.url=http://localhost:9000 \
    -Dsonar.token=$SONAR_TOKEN
```

Quét **cả repo** (Backend + Frontend) bằng `sonar-scanner` với `sonar-project.properties` ở gốc:

```bash
cd Backend  && mvn clean verify        # sinh jacoco.xml TRƯỚC
cd ../Frontend && npm run test:coverage  # sinh lcov.info TRƯỚC
cd ..
sonar-scanner -Dsonar.host.url=http://localhost:9000 -Dsonar.token=$SONAR_TOKEN
```

Sonar **chỉ đọc lại** báo cáo đã có; chạy Sonar mà chưa chạy test thì nó báo độ phủ 0%.

**Không ghi token vào repo.** Truyền qua biến môi trường, hoặc Secret của GitHub Actions.

## 3. Ngưỡng

`Backend/pom.xml` có hai property:

```xml
<jacoco.line.min>0.80</jacoco.line.min>
<jacoco.branch.min>0.80</jacoco.branch.min>
```

`mvn verify` đỏ nếu tụt xuống dưới ngưỡng. Đặt **80%** theo yêu cầu của trưởng nhóm (2026-12-22), sau
khi đo thật trên máy có Docker: `mvn clean verify` **747/747 test**, JaCoCo **93,8% dòng / 87,3% nhánh /
93,3% lệnh**. Đo lại 2026-12-25 sau khi gộp nhánh: **885/885**, 93,8% dòng / 86,4% nhánh. SonarQube ngày 2026-12-22: Backend 92,0%, Frontend 98,1% (Vitest), cả repo 96,6%; Quality Gate
cả ba dự án đều Passed. Ngưỡng vẫn thấp hơn số đang đạt một khoảng để chặn tụt lùi mà không đỏ vô cớ.

Đừng đặt ngưỡng cao hơn mức đang đạt: build sẽ đỏ mỗi lần chạy, và áp lực cho đủ số thường đẻ ra
test rỗng — test không bao giờ đỏ thì tệ hơn là không có test.

## 4. Đọc con số cho đúng — ba cái bẫy

**1. Backend: không có Docker thì số sai nặng.** 22 trong 50 file test backend là integration
test dùng Testcontainers MySQL. Máy không bật Docker thì chúng không chạy, và chúng chính là thứ
phủ `service.impl`, `hibernateDao`, `rest`, `audit`. Đo trong container CI không Docker ngày
2026-12-12 ra **9.8% dòng** — con số đó **không phải** độ phủ của dự án, chỉ là phần chạy được.

**2. Frontend: 140 test E2E không được tính.** Bộ `Test_cases/` lái giao diện bằng Chromium thật
qua Playwright. Vitest không quan sát được tiến trình đó nên phần mã mà E2E chạy qua **không**
vào `lcov.info`. Độ phủ Frontend đo được (14.44% dòng ngày 2026-12-12) chỉ phản ánh test đơn vị.

**3. Phần nào đo trọn vẹn thì số cao.** `rule/` của Backend là Java thuần, không cần Docker, và
đo được **98.6% dòng / 90.9% nhánh**. Đó mới là tín hiệu đáng tin về chất lượng test.

## 5. Những gì cố ý không tính vào độ phủ

Khai ở cả `Backend/pom.xml` (JaCoCo `<excludes>`) và `sonar-project.properties`, phải giữ khớp
nhau nếu không hai bên ra hai con số khác nhau:

| Loại trừ | Lý do |
|---|---|
| `RisBackendApplication` | chỉ có `main()`, không có nhánh nào để kiểm |
| `**/*MapperImpl` | MapStruct sinh lúc build — đo nó là đo chất lượng máy sinh mã |
| `config/**` | chỉ tạo bean, không chứa logic nghiệp vụ |
| `Frontend/src/main.tsx` | điểm gắn React vào DOM |
| `Frontend/src/shared/api/mock/**` | mock server chỉ phục vụ dev/test, không chạy khi deploy |

## 6. Việc còn lại

- [x] Chạy `cd Backend && mvn verify` trên máy **có Docker** để lấy con số thật, rồi điền vào đây
      và đặt ngưỡng `jacoco.*.min` (2026-12-22: 80% dòng / 80% nhánh, xem mục 3).
- [ ] Dựng một máy chủ SonarQube cho nhóm (hoặc dùng SonarCloud) và thêm bước quét vào CI —
      hiện CI mới sinh và lưu báo cáo, **chưa đẩy lên Sonar** vì chưa có máy chủ và token.
- [x] Nhóm chốt ngưỡng độ phủ tối thiểu cho đồ án: trên 80% (trưởng nhóm, 2026-12-22).
