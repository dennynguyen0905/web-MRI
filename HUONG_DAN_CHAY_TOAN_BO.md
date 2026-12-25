# Chạy toàn bộ VR-RIS PACS (RIS + PACS + OHIF + AI trên GPU)

Hướng dẫn cho máy Windows. Làm đúng thứ tự; các bước 3 và 4 chỉ làm **một lần**.

> Đây là đồ án môn học, dữ liệu giả. AI chỉ là **gợi ý nghiên cứu**, không phải công cụ chẩn đoán — luôn cần bác sĩ xác nhận.

## 0. Chuẩn bị

| Cần | Ghi chú |
|---|---|
| Docker Desktop | Compose **≥ 2.20** (file compose dùng `include`) — `docker compose version` |
| Node.js 22 | chỉ cần nếu muốn chạy RIS bằng `npm run dev` thay cho Docker |
| Python **3.11** | không dùng 3.12+ (PyTorch/MONAI bản đã thử là 3.11) |
| Card NVIDIA + driver mới | đã thử RTX 2000 Ada 16 GB. VRAM ≥ 8 GB chạy mức tốt nhất; không có GPU xem mục 7 |
| File model `model_brats_gli_dice0.9017.pt` (332 MB) | **không nằm trong Git** — xin người gửi bạn |
| ~10 GB ổ đĩa trống | ảnh Docker + PyTorch CUDA |

## 1. Lấy mã nguồn

```powershell
git clone https://github.com/dennynguyen0905/web-MRI.git
cd web-MRI
git checkout <nhánh người gửi đã đẩy>      # ví dụ: Linh
```

## 2. Bật RIS + PACS (Orthanc) + OHIF bằng Docker

```powershell
docker compose -f deploy/compose/docker-compose.full.yml up -d --build
```

Lần đầu mất vài phút (build backend Maven + frontend). Khi xong:

| Gì | Địa chỉ |
|---|---|
| RIS (giao diện chính) | http://localhost:8090 |
| Xem ảnh (OHIF) | Bấm **Xem ảnh** trong RIS; không có địa chỉ mở thẳng |
| Orthanc (PACS) | http://localhost:8042 (chỉ mở được trên chính máy này) |
| Dịch vụ AI (bước 5) | http://127.0.0.1:8050 |

Đăng nhập RIS: tài khoản `bscdha` (bác sĩ CĐHA), mật khẩu `123456`. Các tài khoản demo khác (`admin`, `bsduyet`, …) cùng mật khẩu. Riêng máy đang phục vụ `mri.dtree.dev` đã đổi mật khẩu (`doc/19` mục 13.4) — hỏi người giữ máy.

> Bản RIS trong Docker gọi **backend thật** (`VITE_API_MODE=live` trong `deploy/docker/frontend.Dockerfile`), dữ liệu nằm trong MySQL và được Flyway nạp sẵn lúc khởi động (`database/migrations`). Mọi bệnh nhân đều là dữ liệu giả. Muốn xem giao diện mà không cần backend: `cd Frontend && VITE_API_MODE=mock npm run dev`.

Nếu cổng 8090/8091/8042/4242 bị chương trình khác chiếm, sửa phần `ports:` trong `deploy/compose/docker-compose.full.yml`. Cổng MySQL (mặc định **3308**) đổi bằng biến `MYSQL_PORT` trong `database/.env`.

## 3. Dựng dịch vụ AI (một lần)

```powershell
cd ai-panel\inference-server
py -3.11 -m venv .venv
.\.venv\Scripts\pip install torch --index-url https://download.pytorch.org/whl/cu121
.\.venv\Scripts\pip install -r requirements.txt
mkdir models
```

Chép file `model_brats_gli_dice0.9017.pt` vào `ai-panel\inference-server\models\`.

(`cu121` hợp với driver hỗ trợ CUDA 12.x; nếu cài torch báo không khớp, xem ghi chú đầu `requirements.txt` để chọn `cu126`/`cu128`.)

## 4. Nạp 2 ca MRI u não vào PACS (một lần)

Orthanc còn trống nên cần ảnh để AI có cái đọc. Script này tải 2 ca công khai (~22 MB) rồi tạo đúng hai ca của RIS: **BN2608650 Nguyễn Thị Ngọc Ánh** và **BN2608680 Trần Minh Khang**:

```powershell
cd ai-panel\inference-server
powershell -ExecutionPolicy Bypass -File tools\setup_demo.ps1
```

Ảnh tải về `%USERPROFILE%\vr-ris-data\msd` (ngoài repo). Chạy lại script là an toàn: ca nào đã có ảnh thì bỏ qua.

Nguồn ảnh: Medical Segmentation Decathlon, Task01 BrainTumour — ảnh BraTS đã khử danh tính, giấy phép CC-BY-SA 4.0 (Antonelli et al., *Nature Communications* 2022). Tên bệnh nhân trong RIS/PACS là tên giả, **ảnh không phải của người có tên đó**.

## 5. Bật dịch vụ AI

```powershell
ai-panel\inference-server\run.ps1
```

Để cửa sổ đó mở. Kiểm tra ở cửa sổ khác:

```powershell
curl.exe http://127.0.0.1:8050/health
```

Phải thấy `"cuda_available":true`, `"model_loaded":true`, `"pacs_reachable":true`.

## 6. Dùng thử

1. Vào http://localhost:8090, đăng nhập `bscdha` / `123456`.
2. Chọn ca **Nguyễn Thị Ngọc Ánh** (BN2608650) hoặc **Trần Minh Khang** (BN2608680) → **Xem ảnh** → OHIF mở ra.
3. Tab **AI** bên phải → **▶ Chạy phân tích AI** (khoảng 10 giây trên GPU).
4. Xong, panel hiện nhãn đề xuất, thể tích (mL) và nội dung nháp cho báo cáo. Bật công tắc **"Hiện vùng AI đánh dấu"** để tô lên ảnh: đỏ = bắt thuốc, xanh dương = hoại tử, xanh lá = phù. Thanh trượt chỉnh độ trong suốt.

Trình xem ảnh chỉ mở được ca đã bấm **Xem ảnh** từ RIS (`doc/07-pacs-dicom.md` mục 6.5). Dán link của ca khác thì trang đưa về RIS.

## 7. Sự cố thường gặp

| Triệu chứng | Cách xử lý |
|---|---|
| Panel AI là bản mẫu ("Có gợi ý AI" thu gọn, không có nút) | Trình duyệt giữ bản cũ → **Ctrl+F5** |
| "Dịch vụ AI trên máy này chưa chạy" | Chưa bật bước 5 (hoặc cửa sổ `run.ps1` đã đóng) |
| "Dịch vụ AI chưa có vùng đánh dấu cho ca này…" | Khởi động lại `run.ps1`, rồi bấm **Chạy lại phân tích AI** trong panel |
| "Ca này thiếu chuỗi T2 FLAIR, T1, …" | Chưa chạy bước 4, hoặc đang mở ca khác (MRA mạch máu không đủ 4 chuỗi T1/T1c/T2/FLAIR) |
| `include` lỗi khi `docker compose up` | Cập nhật Docker Desktop (cần Compose ≥ 2.20) |
| Lệnh bước 4 báo không nối được Orthanc | Chưa chạy xong bước 2: `docker compose -f deploy/compose/docker-compose.full.yml ps` |
| Không có GPU NVIDIA | Chưa kiểm chứng chạy bằng CPU (có đặt `AI_DEVICE=cpu`, chậm hơn nhiều). Để chỉ xem giao diện AI Panel với dữ liệu mẫu, đặt `aiApiUrl: 'mock'` trong `deploy/docker/ohif-app-config.js` rồi Ctrl+F5 |

## 8. Dừng

- Dịch vụ AI: Ctrl+C trong cửa sổ `run.ps1`.
- Docker: `docker compose -f deploy/compose/docker-compose.full.yml down`. Thêm `-v` nếu muốn xoá cả ảnh trong Orthanc và dữ liệu MySQL (sau đó phải chạy lại bước 4).

## Thêm thông tin

- AI backend, API, cấu hình, đo thử: `ai-panel/inference-server/README.md`
- AI Panel (React) và extension OHIF: `ai-panel/README.md`
- Kiến trúc cả dự án: `README.md` (gốc repo) và thư mục `doc/`
- Đưa lên staging/production: `doc/19-van-hanh-production.md` — file này chỉ dành cho máy cá nhân
