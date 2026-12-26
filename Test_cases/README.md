# Test_cases — Bộ kiểm thử chốt cuối trước deploy

Thư mục này do người phụ trách **test + frontend** sở hữu. Nó tách khỏi `Frontend/` và `Backend/`
để việc kiểm thử không phụ thuộc vào ai đang sửa code sản phẩm.

> **Đổi ngôn ngữ (2026-12-03).** Bộ test trước đây viết bằng TypeScript (Vitest + Playwright for
> Node). Theo yêu cầu của nhóm trưởng, toàn bộ đã chuyển sang **Java 21 + JUnit 5 + Playwright
> for Java**, chạy bằng Maven. Các file `.ts` cũ đã gỡ khỏi cây thư mục (vẫn tra được trong lịch
> sử git).

## Chạy thế nào

```bash
cd Test_cases
mvn test                      # chạy toàn bộ 147 test
mvn test -Dtest=SmokeTest     # chạy một lớp
mvn test -Dtest=RbacUiTest\$ChuaDoc   # chạy một lớp lồng
```

Kết quả chi tiết nằm ở `target/surefire-reports/`, log của dev server ở
`target/vite-dev-server.log`, ảnh chụp màn hình ở `reports/screenshots/`.

### Đặt `LANG=C.UTF-8` nếu máy chạy locale POSIX

```bash
LANG=C.UTF-8 mvn test
```

Thiếu dòng này thì tiếng Việt **trong thông báo lỗi** in ra thành `Ch?a ??c`. Việc so khớp vẫn
đúng — chỉ là đọc lỗi không nổi. CI đã đặt sẵn biến này.

### Lần chạy gần nhất

2026-12-26, sau khi thu gọn thanh trạng thái worklist còn 5 tab: **147/147** (Linux, mock mode, chạy 2 lần liên tiếp đều xanh).
Muốn chạy nhanh bằng cách chia nhiều phần song song thì mỗi phần cần cổng riêng (`-Dqa.port=`) và một bản sao riêng của thư mục
này. Test đầu tiên của mỗi phần có thể hết giờ 10 giây vì Vite phải biên dịch lần đầu — chạy lại riêng test đó trước khi kết
luận là lỗi.

### Trình duyệt

`pom.xml` mặc định trỏ `qa.chromium` vào `/opt/pw-browsers/chromium` (ảnh container phát triển).
Máy khác thì chọn một trong hai:

```bash
# a) đã cài Chromium của Playwright ở chỗ khác
mvn test -Dqa.chromium= -Dqa.browsersPath="$HOME/.cache/ms-playwright"

# b) trỏ thẳng vào file thực thi
mvn test -Dqa.chromium=/duong/dan/toi/chrome
```

Playwright Java **1.63.0** khớp với bản `chromium-1243`. Đổi version Playwright thì phải đổi cả
trình duyệt, nếu không nó báo `Executable doesn't exist at …chromium_headless_shell-1255…`.

### Không cần Docker, không cần backend

E2E chạy trên **mock mode** của Frontend. `DevServer` **đặt tường minh** `VITE_API_MODE=mock` khi
bật `npm run dev`.

> Dòng này bắt buộc từ 2026-12-09. Trước đó `mock` là mặc định nên không cần; commit `5a52194` đổi
> mặc định của `Frontend/src/shared/api/client.ts` thành `live`, nghĩa là nếu không ép thì cả bộ
> test sẽ gọi thẳng backend thật — ở runner không có backend, không có MySQL, không có Docker nên
> mọi request trả 500 và **cả 147 test đỏ**, mà thông báo lỗi lại trông y hệt lỗi giao diện. Toàn bộ luồng nghiệp vụ, mã lỗi 403/409/422 và dữ liệu
seed V7/V8 đều được `Frontend/src/shared/api/mock/mockClient.ts` mô phỏng.

Điều này quan trọng: container CI và máy dev thường **không có Docker daemon**, nên các file test
integration của backend (dùng Testcontainers MySQL) không chạy được. E2E ở đây vẫn chạy.

Muốn kiểm thật vào backend thì phải sửa `DevServer` (nay nó ép `mock`), đồng thời bật backend và
MySQL trước.

## Cấu trúc

| Đường dẫn | Nội dung | Git |
|---|---|---|
| `00-test-plan.md` | Kế hoạch test, phạm vi, tiêu chí vào/ra của cổng deploy | commit |
| `01-traceability-matrix.md` | Ma trận truy vết: TC-xx / US-xxx / RBAC-xx → test nào phủ → trạng thái | commit |
| `02-uat-checklist.md` | Kịch bản test thủ công kiểu người dùng, in ra tick tay được | commit |
| `pom.xml` | Khai báo Maven: Java 21, JUnit 5, Playwright for Java | commit |
| `src/test/java/com/vrris/qa/support/` | Hạ tầng dùng chung (xem bảng dưới) | commit |
| `src/test/java/com/vrris/qa/e2e/` | 15 lớp test, 147 test | commit |
| `target/` | Kết quả build + báo cáo surefire | gitignore |
| `reports/` | **Báo cáo lỗi + ảnh chụp** | **gitignore** |

### Lớp hạ tầng

| Lớp | Việc |
|---|---|
| `DevServer` | Bật `npm run dev` của Frontend một lần cho cả lần chạy, đợi cổng lên, tắt khi JVM thoát. **Đây là thứ Playwright for Java không có sẵn** — bản JavaScript có mục `webServer` trong config, bản Java thì không. |
| `BaseE2ETest` | Lớp cha: mở trình duyệt, cấp cho mỗi test một `BrowserContext` sạch, viewport 1600×950, timeout assert 10s, gom lỗi console, hàm `shot()`. |
| `Accounts` | 7 tài khoản seed V7/V8 và mã bệnh nhân seed. |
| `Worklist` | Thao tác dùng chung: `login`, `loginRaw`, `goToWorklist`, `mainTable`, `column`, `rows`, `tab`/`openTab` (5 tab trạng thái, `TABS`/`TAB_STATUSES`), `rowStatuses`/`selectedRowStatus` (đọc cột Trạng thái), `selectRowWithStatus` (mở đúng tab chứa trạng thái rồi bấm hàng đầu tiên đúng trạng thái), `selectRowByHolder`, `panelField`, `panelButton`, `visibleTransitionButtons`. `login` tự đi tiếp sang worklist vì từ 2026-12-09 ADMIN đăng nhập xong vào thẳng trung tâm quản trị `/admin`; muốn dừng ở trang mặc định của vai trò thì dùng `loginRaw`. |

### [LƯU Ý] Về `reports/`

Thư mục này **không được git theo dõi** (theo yêu cầu: tài liệu lỗi không vào repo chung).
Hệ quả: **nội dung trong đó sẽ mất khi container/máy bị dọn.** Đã từng mất một báo cáo QA đầy
đủ vì lý do này. Hãy tải `reports/` về máy sau mỗi phiên làm việc.

## Quy ước viết test

- Mỗi test **phải trích mã truy vết** trong `@DisplayName` hoặc comment: `TC-09`, `US-KTV-08`,
  `RBAC-12`, `SM-11`, `T10`. Không có mã thì không biết test đang bảo vệ yêu cầu nào.
- `test.describe` của TypeScript → `@Nested` của JUnit 5. Lớp lồng vẫn dùng chung vòng đời
  `@BeforeEach` của `BaseE2ETest`, nên mỗi test vẫn có `BrowserContext` riêng.
- Phát hiện lỗi thì ghi vào `reports/bug-report.md` kèm ảnh, **đừng** để test đỏ vĩnh viễn: test
  đỏ thường trực làm cả bộ mất giá trị gác cổng. Test khóa **hành vi đúng mong đợi** chỉ được
  thêm sau khi lỗi đã sửa.

## Ba cái bẫy đã vấp khi chuyển sang Java

Ghi lại để người sau không mất thời gian lần nữa.

1. **Đừng dùng `Pattern.quote()` trong mẫu gửi cho Playwright.** Playwright chuyển
   `java.util.regex.Pattern` sang `RegExp` của JavaScript bằng cách gửi nguyên chuỗi mẫu sang
   trình duyệt, mà JS **không hiểu** cú pháp `\Q…\E` của Java. Mẫu `^\QChưa đọc\E` trở thành
   "tìm chuỗi `QChưa đọcE`" và không bao giờ khớp — 41 test treo 10 giây rồi báo timeout, không
   có lỗi nào nói rõ nguyên nhân.
2. **`java.net.http.HttpClient` treo khi thăm dò dev server của Vite.** Mặc định nó dùng HTTP/2
   và gửi yêu cầu nâng cấp h2c mà Vite không trả lời. `DevServer` dùng `HttpURLConnection`
   (chỉ HTTP/1.1) nên an toàn — đừng "hiện đại hóa" nó mà quên ghim
   `HttpClient.Version.HTTP_1_1`.
3. **`npm` sinh `vite` làm tiến trình con.** Phải diệt `process.descendants()` trước tiến trình
   cha, nếu không `vite` bị mồ côi và lần chạy sau hỏng vì `--strictPort`.

## Quan hệ với test của `Frontend/`

`Frontend/` vẫn giữ bộ Vitest riêng (`cd Frontend && npm run test`). Đó là **unit test
của chính mã nguồn frontend** — chúng gọi thẳng vào hàm TypeScript nên không thể viết bằng Java.
Chúng thuộc về người viết frontend, không phải bộ kiểm thử chốt cuối ở đây.

Ba file unit test TypeScript **trong thư mục này** (`unit/format`, `unit/status`,
`unit/stateMachine`) đã được chuyển chứ không bị bỏ:

| Unit test TypeScript cũ | Giờ nằm ở đâu |
|---|---|
| `unit/status.spec.ts` (11 test) | `e2e/StatusLabelTest.java` — kiểm cùng luật nhưng ở tầng giao diện: đủ 7 trạng thái, `CANCELLED` có nhãn "Đã hủy", 4 tab trạng thái phủ kín 7 trạng thái không chồng lấn, mỗi tab chỉ chứa ca của tab, "Đã hủy" giảm nổi bật, "Đang đọc"/"Đọc xong" cùng hình khác màu |
| `unit/format.spec.ts` (16 test) | `e2e/AgeDisplayTest.java` (hiển thị tuổi theo `dob_precision`) + `Backend/src/test/java/com/vrris/pacs/rule/AgeCalculatorTest.java` đã có sẵn bằng Java |
| `unit/stateMachine.spec.ts` (14 test) | `e2e/TransitionsTest.java` (T2–T10 trên giao diện) + `Backend/src/test/java/com/vrris/pacs/rule/StudyStateMachineTest.java` và `TransitionPolicyTest.java` đã có sẵn bằng Java |
