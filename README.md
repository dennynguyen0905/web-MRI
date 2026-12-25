# VR-RIS PACS

[![Backend CI](https://github.com/dennynguyen0905/web-MRI/actions/workflows/backend-ci.yml/badge.svg?branch=main)](https://github.com/dennynguyen0905/web-MRI/actions/workflows/backend-ci.yml)
[![Frontend CI](https://github.com/dennynguyen0905/web-MRI/actions/workflows/frontend-ci.yml/badge.svg?branch=main)](https://github.com/dennynguyen0905/web-MRI/actions/workflows/frontend-ci.yml)

Phần mềm web quản lý ca chụp X-quang, CT, MRI và siêu âm trong bệnh viện: từ lúc bác sĩ chỉ định chụp, kỹ thuật viên đưa ảnh lên, bác sĩ đọc phim và viết báo cáo, đến khi kết quả được duyệt và in phiếu.

**Xem bản đang chạy: [mri.dtree.dev](https://mri.dtree.dev)** (cần tài khoản, hãy hỏi nhóm phát triển)

[![Màn hình danh sách ca chụp, bên phải là thông tin bệnh nhân đang chọn](doc/anh-giao-dien/01-danh-sach-ca-chup.png)](https://mri.dtree.dev)

> Đây là đồ án môn học, không dùng để khám chữa bệnh. Mọi bệnh nhân trong hệ thống và trong ảnh đều là giả.

**Mục lục:** [Dự án làm gì](#dự-án-làm-gì) · [Luồng chức năng](#luồng-chức-năng) · [Giao diện](#giao-diện) · [Ai làm được gì](#ai-làm-được-gì) · [Kiến trúc](#kiến-trúc) · [Chạy trên máy](#chạy-trên-máy) · [Những phần chưa có](#những-phần-chưa-có) · [Tài liệu](#tài-liệu)

## Dự án làm gì

Khoa chẩn đoán hình ảnh thường cần hai hệ thống đi cùng nhau. **RIS** quản lý công việc: ai cần chụp gì, ca đang ở bước nào, kết quả ra sao. **PACS** là kho lưu ảnh chụp. Dự án này xây phần RIS và nối nó với một PACS mã nguồn mở, để cả quy trình làm trên một trang web.

- **Một danh sách chung** cho mọi ca chụp, lọc theo trạng thái, loại máy, thời gian, chỉ định.
- **Xem ảnh ngay trên trình duyệt**, không phải tải về máy.
- **Người đọc và người duyệt là hai người khác nhau.** Ca đang có người mở thì người khác không sửa chồng lên được.
- **Mỗi lần xem, sửa, duyệt đều được ghi lại**, kể cả lần bị từ chối vì không đủ quyền.
- **Báo cáo có phiên bản.** Mở lại ca đã duyệt sẽ tạo bản mới, bản cũ vẫn còn.

## Luồng chức năng

![Sơ đồ: bác sĩ lâm sàng tạo chỉ định, kỹ thuật viên đưa ảnh vào PACS, bác sĩ chẩn đoán hình ảnh đọc và viết báo cáo, bác sĩ duyệt chốt kết quả](doc/diagrams/00-readme-luong-ca-chup.png)

1. **Bác sĩ lâm sàng** tạo chỉ định chụp cho bệnh nhân, ghi bệnh sử, xét nghiệm và thuốc đang dùng.
2. **Kỹ thuật viên** chụp, đưa ảnh vào PACS rồi xác nhận đã đủ ảnh. Ca chuyển sang chờ đọc.
3. **Bác sĩ chẩn đoán hình ảnh (CĐHA)** mở ca, xem ảnh và viết báo cáo. Khi báo cáo được lưu chính thức, ca chuyển sang chờ duyệt.
4. **Bác sĩ duyệt** kiểm tra lại, rồi duyệt hoặc trả về cho người đọc sửa.
5. Kết quả đã duyệt được in thành phiếu và nằm trong lịch sử khám của bệnh nhân.

Mỗi ca luôn ở đúng một trạng thái. Màu dưới đây cũng là màu chữ trên giao diện:

![Sơ đồ: chờ thực hiện, chưa đọc, đang đọc, đọc xong, đang duyệt, duyệt xong, và các bước quay lui](doc/diagrams/00-readme-trang-thai.png)

## Giao diện

Bấm vào ảnh để xem cỡ lớn.

<table>
  <tr>
    <td width="50%" valign="top"><a href="doc/anh-giao-dien/02-thong-tin-lam-sang.png"><img src="doc/anh-giao-dien/02-thong-tin-lam-sang.png" alt="Cửa sổ thông tin lâm sàng"></a><br><b>Thông tin lâm sàng</b><br>Bệnh sử, xét nghiệm, đơn thuốc, phẫu thuật. Mỗi lần sửa lưu một phiên bản.</td>
    <td width="50%" valign="top"><a href="doc/anh-giao-dien/03-xem-anh-mri.png"><img src="doc/anh-giao-dien/03-xem-anh-mri.png" alt="Trình xem ảnh MRI não"></a><br><b>Xem ảnh</b><br>Phóng to, đo kích thước, chỉnh độ sáng, xem theo ba mặt cắt.</td>
  </tr>
  <tr>
    <td valign="top"><a href="doc/anh-giao-dien/04-bao-cao-ket-qua.png"><img src="doc/anh-giao-dien/04-bao-cao-ket-qua.png" alt="Cửa sổ báo cáo kết quả"></a><br><b>Báo cáo kết quả</b><br>Nội dung báo cáo, cùng lịch sử ai đã chuyển ca lúc nào.</td>
    <td valign="top"><a href="doc/anh-giao-dien/05-lich-su-kham.png"><img src="doc/anh-giao-dien/05-lich-su-kham.png" alt="Lịch sử khám của bệnh nhân"></a><br><b>Lịch sử khám</b><br>Mọi lần khám, ca chụp và kết luận của một bệnh nhân theo thời gian.</td>
  </tr>
  <tr>
    <td valign="top"><a href="doc/anh-giao-dien/06-trang-quan-tri.png"><img src="doc/anh-giao-dien/06-trang-quan-tri.png" alt="Trang quản trị"></a><br><b>Trang quản trị</b><br>Tài khoản, danh mục, buồng giường, ca đang bị giữ, nhật ký.</td>
    <td valign="top"><a href="doc/anh-giao-dien/07-phieu-ket-qua.png"><img src="doc/anh-giao-dien/07-phieu-ket-qua-nho.png" alt="Phiếu kết quả dạng PDF"></a><br><b>Phiếu kết quả</b><br>Bản PDF in cho bệnh nhân, chỉ in được khi báo cáo đã duyệt.</td>
  </tr>
</table>

<sub>Ảnh MRI: bộ công khai Medical Segmentation Decathlon, Task01 BrainTumour (CC BY-SA 4.0), đã khử danh tính. Tên và mã trên ảnh là giả.</sub>

## Ai làm được gì

| Việc | Bác sĩ lâm sàng | Kỹ thuật viên | Bác sĩ CĐHA | Bác sĩ duyệt | Quản trị |
|---|:---:|:---:|:---:|:---:|:---:|
| Tạo, sửa chỉ định | Có | Có | | | |
| Sửa thông tin lâm sàng | Có | | | | |
| Đưa ảnh lên, xác nhận đủ ảnh | | Có | | | |
| Viết báo cáo | | | Có | | |
| Duyệt hoặc trả lại báo cáo | | | | Có | |
| Mở lại ca đã duyệt | | | | Có | Có |
| Hủy ca chưa có ảnh | | Có | | | Có |
| Xem ảnh, lịch sử khám, in phiếu | Có | Có | Có | Có | Có |
| Quản lý tài khoản, danh mục, xem nhật ký | | | | | Có |

Quản trị viên không đọc và không duyệt ca. Quyền được kiểm tra ở máy chủ, không chỉ ẩn nút trên giao diện. Bản đầy đủ: [doc/06-rbac-matrix.md](doc/06-rbac-matrix.md).

## Kiến trúc

![Sơ đồ: trình duyệt, web RIS và trình xem OHIF, backend Spring Boot, MySQL, kho ảnh Orthanc, HIS và máy chụp giả lập, phần AI nghiên cứu](doc/diagrams/00-readme-kien-truc.png)

RIS không giữ ảnh; toàn bộ ảnh nằm trong PACS. Muốn xem ảnh phải đăng nhập và mở ca từ RIS, kho ảnh không mở thẳng ra Internet. **HIS** là phần mềm quản lý chung của bệnh viện, trong đồ án được thay bằng bản giả lập.

| Phần | Công nghệ | Thư mục |
|---|---|---|
| Giao diện | React 19, TypeScript, Vite, Tailwind CSS | [`Frontend/`](Frontend/README.md) |
| Backend | Java 21, Spring Boot, Hibernate | [`Backend/`](Backend/README.md) |
| Dữ liệu | MySQL 8.4, Flyway | [`database/`](database/README.md) |
| Ảnh y tế | Orthanc (PACS), OHIF Viewer | [`deploy/`](deploy) |
| Kiểm thử giao diện | JUnit 5, Playwright | [`Test_cases/`](Test_cases/README.md) |
| AI phân vùng u não (nghiên cứu) | PyTorch, MONAI | [`ai-panel/`](ai-panel/README.md), [`neuroview/`](neuroview/README.md) |

## Chạy trên máy

Cần Docker Desktop (Compose 2.20 trở lên). Lần đầu mất vài phút để build.

```bash
git clone https://github.com/dennynguyen0905/web-MRI.git
cd web-MRI
docker compose -f deploy/compose/docker-compose.full.yml up -d --build
```

Mở <http://localhost:8090>. Tài khoản thử, cách nạp ảnh mẫu và cách bật AI: [HUONG_DAN_CHAY_TOAN_BO.md](HUONG_DAN_CHAY_TOAN_BO.md).

Chỉ muốn xem giao diện, không cần Docker (Node.js 22, dữ liệu giả nằm trong trình duyệt):

```bash
cd Frontend
npm install
VITE_API_MODE=mock npm run dev
```

Trên Windows PowerShell, thay dòng cuối bằng `$env:VITE_API_MODE = "mock"; npm run dev`.

## Những phần chưa có

- Kết nối với HIS thật và gửi kết quả trả về HIS.
- Tự gửi danh sách ca sang máy chụp; hiện kỹ thuật viên xác nhận bằng tay.
- AI trong quy trình chính thức. Phần AI hiện chỉ để nghiên cứu, bác sĩ luôn là người kết luận.

## Tài liệu

| Muốn tìm hiểu | Đọc |
|---|---|
| Phạm vi dự án | [doc/01-scope.md](doc/01-scope.md) |
| Cơ sở dữ liệu | [doc/02-erd.md](doc/02-erd.md) |
| Quy tắc chuyển trạng thái | [doc/03-state-machine.md](doc/03-state-machine.md) |
| API | [doc/api/openapi.yaml](doc/api/openapi.yaml) |
| Kiến trúc backend | [doc/15-kien-truc-backend.md](doc/15-kien-truc-backend.md) |
| Triển khai và vận hành | [doc/19-van-hanh-production.md](doc/19-van-hanh-production.md) |

Tài liệu trong `doc/` có chỗ ghi "README mục X": đó là bản kế hoạch cũ, đã gỡ khỏi trang này, [xem lại ở đây](https://github.com/dennynguyen0905/web-MRI/blob/eecc94c/README.md).
