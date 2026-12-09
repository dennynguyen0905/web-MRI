# Mã nguồn NeuroView — phần trước khi đóng gói

Đây là mã của **bản cài 1.2.1**. Model huấn luyện trên **BraTS 2023 công khai**, trong gói **không có ảnh bệnh viện nào**.

## Phần mềm gồm ba lớp

| Lớp | Tệp | Việc |
|---|---|---|
| Giao diện | `ohif_tich_hop.patch` + `OHIF_tep_moi/` | OHIF Viewer bản `v3.14.0-beta.16`, em sửa 43 tệp và thêm 29 tệp |
| Vỏ Electron | `desktop/main.js` | bật máy chủ nội bộ trên chính máy đó, mở cửa sổ, gọi AI |
| AI | `desktop/ai_build/chay_ai.py` | đọc DICOM → NIfTI → model → DICOM SEG, trả kết quả cho giao diện |

## Trong gói có gì

| Thư mục / tệp | Là gì |
|---|---|
| `ohif_tich_hop.patch` | phần sửa trong mã OHIF: nút Chạy AI, nút Ảnh máy chụp, bảng kích thước, giao diện tiếng Việt, đo 3D |
| `OHIF_tep_moi/` | tệp mới thêm vào OHIF, giữ nguyên đường dẫn |
| `desktop/` | vỏ Electron, cấu hình đóng gói, script gom giao diện |
| `desktop/ai_build/` | phần AI chạy trong máy, cấu hình PyInstaller, danh sách thư viện |
| `inference/` | chạy model, tiền xử lý ảnh thô của máy chụp, script đánh giá |
| `ohif/` | đổi NIfTI sang DICOM, sinh DICOM SEG |
| `brats_auto3dseg/` | mã huấn luyện MONAI Auto3DSeg |
| `model_brats_gli_dice0.9017.pt` | trọng số bản cài đang dùng, 332 MB |

## Chạy thử từ mã nguồn

**Giao diện.** OHIF là mã nguồn mở nên em chỉ gửi phần sửa:

    git clone https://github.com/OHIF/Viewers.git OHIF_Viewers
    cd OHIF_Viewers
    git checkout v3.14.0-beta.16
    git apply ..\ohif_tich_hop.patch
    # chép toàn bộ OHIF_tep_moi\ đè vào OHIF_Viewers\, giữ nguyên cấu trúc
    yarn install
    yarn dev

Phải đúng tag `v3.14.0-beta.16`, bản mới hơn thì bản vá không áp được.

**AI trên một ca.** Ca đã có đủ 4 chuỗi kiểu BraTS (`-t1c`, `-t1n`, `-t2w`, `-t2f`):

    python inference/infer_brats.py --case <thư mục ca> --ckpt model_brats_gli_dice0.9017.pt

Ảnh thô lấy thẳng từ máy chụp thì tiền xử lý trước (chọn 4 chuỗi, đổi sang
NIfTI, nắn về T1c, đưa về 1 mm, tách sọ HD-BET). Thêm `--dry` để chỉ xem nó chọn
chuỗi nào:

    python inference/preprocess_dicom.py --case <thư mục hoặc .zip> --out <thư mục ra> --device cpu

## Đóng gói thành bản cài .exe

Đặt các thư mục `OHIF_Viewers/`, `desktop/`, `inference/`, `ohif/` cạnh nhau
trong một thư mục gốc. **Chạy bằng PowerShell, không dùng Git Bash.**

**Cần chuẩn bị ngoài gói này:**

- Node.js 24 (em dùng v24.7.0), Yarn, Python 3.12
- Trọng số HD-BET khoảng 120 MB ở `~/hd-bet_params/release_2.0.0`. HD-BET tự tải
  về ở lần chạy tiền xử lý đầu tiên, khi máy có mạng
- Ca mẫu `BraTS-GLI-01748-000` đặt ở `ohif/dicom_out/`. Có thể chép từ bản cài
  1.2.1 thầy đang có, thư mục `resources/du_lieu/` nơi cài phần mềm

**Các bước:**

    # 1. Dựng giao diện
    cd OHIF_Viewers\platform\app
    $env:NODE_ENV="production"; $env:APP_CONFIG="config/desktop.js"; $env:PUBLIC_URL="/"
    npx rspack build --config .webpack/webpack.pwa.js
    cd ..\..\..

    # 2. Môi trường AI chạy CPU, rồi đóng băng thành chay_ai.exe
    cd desktop\ai_build
    python -m venv venv_cpu
    venv_cpu\Scripts\pip install -r moi_truong_cpu.txt --extra-index-url https://download.pytorch.org/whl/cpu
    venv_cpu\Scripts\python -m PyInstaller --noconfirm chay_ai.spec
    cd ..\..

    # 3. Đặt AI và model vào chỗ Electron tìm
    New-Item -ItemType Directory -Force desktop\ai | Out-Null
    Copy-Item -Recurse desktop\ai_build\dist\chay_ai desktop\ai\chay_ai
    Copy-Item model_brats_gli_dice0.9017.pt desktop\ai\model.pt

    # 4. Gom giao diện và ca mẫu
    python desktop\tao_bieu_tuong.py
    python desktop\chuan_bi.py

    # 5. Đóng gói
    cd desktop
    Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
    npm install
    npm start          # chạy thử trước
    npm run dist       # bản cài ra trong desktop\ban_cai\

## Mấy chỗ dễ hỏng mà không báo lỗi

- **Git Bash đổi `PUBLIC_URL=/` thành đường dẫn Windows** → mở ra trang trắng.
  `chuan_bi.py` có kiểm và dừng lại nếu gặp.
- **Terminal của VS Code đặt sẵn `ELECTRON_RUN_AS_NODE=1`** → Electron chạy như
  Node rồi tắt im lặng. Bước 5 đã xoá biến này.
- **`chay_ai.spec` ghi cứng đường dẫn** `E:/MRI_Project/inference` và
  `E:/MRI_Project/ohif` ở dòng `pathex` — đặt chỗ khác thì sửa dòng đó.
- **torch phải đúng bản `2.6.0+cpu`, numpy dưới 2.** Bản GPU làm bản cài nặng
  thêm vài GB.

## Huấn luyện lại

Xem `brats_auto3dseg/README.md`. Model: **SegResNetDS**, 4 kênh vào theo thứ tự
`t2f, t1n, t1c, t2w`, 3 vùng ra chồng nhau (WT / TC / ET) nên dùng **sigmoid**.

Phần mềm dùng cho nghiên cứu, **chưa được cấp phép làm công cụ chẩn đoán**.
