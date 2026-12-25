# inference-server — AI Backend cục bộ chạy trên GPU

Dịch vụ Python (FastAPI) đứng vào vị trí "AI Backend" của `doc/11-ai-design.md` mục 1.1, chạy model
**NeuroView SegResNetDS** (phân đoạn u não trên 4 chuỗi T1 / T1c / T2 / FLAIR, huấn luyện trên BraTS 2023
công khai) **trên GPU của chính máy này**. Mã model chuyển từ `Bo_ma_nguon_NeuroView/` (xem
"Nguồn gốc mã" bên dưới).

```
Orthanc (PACS) ──REST: tải 4 chuỗi──▶ inference-server ──GPU──▶ mask
      ▲                                      │
      └──────── DICOM SEG (STOW) ────────────┘          AI Panel ──HTTP:8050──▶ inference-server
```

- Ảnh lấy **từ PACS** và kết quả ghi **ngược vào PACS** dưới dạng DICOM SEG (đúng doc/11 mục 1.1, 3.1).
  RIS không thấy ảnh. Bản ghi `ai_analysis` chỉ chứa `StudyInstanceUID` và số đo — **không có tên/mã bệnh nhân**.
- Thư mục tạm chứa DICOM bệnh nhân **bị xóa sau mỗi lần chạy** (`AI_KEEP_TEMP=1` để giữ khi gỡ lỗi).
- Chỉ lắng nghe `127.0.0.1:8050`, CORS chỉ cho origin AI Panel dev (`:5174`) và OHIF (`:8043`).
  **Không có xác thực** — đừng mở cổng này ra mạng (AGENTS.md mục 3). Trình xem ảnh gọi qua `/api/xem-anh/ai`,
  cổng đó đã kiểm đăng nhập và quyền xem ca (`doc/07-pacs-dicom.md` mục 6.5).

## Cài đặt (Windows, đã thử: Python 3.11, RTX 2000 Ada 16 GB)

```powershell
cd ai-panel\inference-server
py -3.11 -m venv .venv
.\.venv\Scripts\pip install torch --index-url https://download.pytorch.org/whl/cu121   # khớp CUDA của máy
.\.venv\Scripts\pip install -r requirements.txt
```

Trọng số model (`model_brats_gli_dice0.9017.pt`, 332 MB, **không commit**) được tìm theo thứ tự:
`AI_MODEL_PATH` → `inference-server/models/*.pt` → `ai-panel/Bo_ma_nguon_NeuroView/*.pt`.

## Chạy

```powershell
docker compose -f deploy/compose/docker-compose.full.yml up -d    # cần Orthanc :8042
ai-panel\inference-server\run.ps1                                  # dịch vụ AI :8050
cd ai-panel; npm run dev                                           # demo panel :5174 → chọn "AI cục bộ"
curl http://127.0.0.1:8050/health                                  # GPU, model, PACS
```

## API (`GET /health` và 5 endpoint dưới `/api/ai`)

| Endpoint | Ý nghĩa |
|---|---|
| `GET /api/ai/studies` | Ca trên PACS + có chạy AI được không (cho màn demo) |
| `GET /api/ai/studies/{uid}/eligibility` | Đủ 4 chuỗi T1/T1c/T2/FLAIR chưa; không đủ → lý do tiếng Việt |
| `GET /api/ai/studies/{uid}/analysis` | `AiAnalysis` (`ai-panel/src/types/aiAnalysis.ts`); **404 = NOT_TRIGGERED** |
| `GET /api/ai/studies/{uid}/mask` | Mask nhãn 0..3 `[lát, hàng, cột]` (gzip+base64) kèm vị trí từng lát — để OHIF vẽ overlay; 404 nếu chưa có |
| `POST /api/ai/studies/{uid}/analysis` | Chạy AI → `202` + `PENDING`. `409` đang chạy · `422` ca không đủ chuỗi · `?force=true` chạy lại |

Mỗi lần chạy: lấy ảnh → chọn chuỗi → (tiền xử lý) → suy luận GPU → ghi SEG vào PACS. Lỗi gắn mã theo
doc/11 mục 2 (`KHONG_LAY_DUOC_ANH`, `TIEN_XU_LY_LOI`, `SUY_LUAN_LOI`, `LUU_PACS_LOI`; quá `AI_TIMEOUT_SECONDS`
= 300 s → `TIMEOUT`). Chạy lại một ca thì **SEG cũ do chính dịch vụ này tạo bị thay** (chỉ xóa đúng series
SEG đã ghi nhận, không đụng series khác). Kết quả lưu ở `work/analyses/*.json` (+ `work/masks/` cho overlay); khởi động lại giữa chừng thì
ca `PENDING` chuyển `FAILED` (không treo vĩnh viễn).

## Tiền xử lý (`AI_PREPROCESS=auto|always|never`)

Model cần 4 chuỗi **cùng một lưới, ~1 mm, đã tách sọ**. `auto` (mặc định):

1. Nếu 4 chuỗi đã đạt (cùng lưới, 0,75–1,3 mm, thể tích khác 0 trong khoảng não 300–2200 mL) → chạy thẳng.
2. Ngược lại, nếu đã cài `requirements-preprocess.txt` (dcm2niix + HD-BET) → chạy 5 bước của NeuroView
   (chọn chuỗi, đổi NIfTI, đồng đăng ký về T1c, 1 mm, tách sọ).
3. Không thì **từ chối với lý do rõ ràng** (`FAILED`), không chạy bừa trên ảnh chưa tách sọ.

> **Chưa kiểm chứng:** nhánh 2 (mã chép nguyên từ NeuroView) chưa chạy thử trong repo này — chưa có ca MRI thật,
> HD-BET cần tải trọng số qua mạng. Nhánh 1 đã chạy thật (xem Kiểm thử).

## Cấu hình

`ORTHANC_URL` (`http://localhost:8042`) · `ORTHANC_USER/PASSWORD` · `AI_MODEL_PATH` · `AI_DEVICE` (`auto`|`cuda`|`cpu`;
`cuda` mà không thấy GPU → báo lỗi, **không âm thầm rơi sang CPU**) · `AI_ROI` (`224,224,144` khi VRAM ≥ 8 GB, không
thì `160,160,128`; hết VRAM tự thử lại với ROI nhỏ) · `AI_OVERLAP` · `AI_TIMEOUT_SECONDS` · `AI_PORT` · `AI_HOST` ·
`AI_ALLOWED_ORIGINS` · `AI_WORK_DIR` · `AI_KEEP_TEMP`.

## Kiểm thử

```powershell
.\.venv\Scripts\python -m pytest tests -q        # 18 test, không cần GPU/PACS
.\.venv\Scripts\python tools\make_synthetic_study.py --orthanc http://localhost:8042   # ca phantom 4 chuỗi
.\.venv\Scripts\python tools\make_synthetic_study.py --orthanc http://localhost:8042 --delete
```

### Ca u não thật công khai (MSD Task01 BrainTumour)

`tools/import_msd_brats.py` nhập một ca của **Medical Segmentation Decathlon – Task01_BrainTumour** (ảnh BraTS 2016/17 đã
khử danh tính, đã tách sọ + đăng ký, 1 mm; CC-BY-SA 4.0 — trích dẫn Antonelli et al., *Nature Communications* 2022) vào Orthanc
thành một study 4 chuỗi, tên bệnh nhân là mã ca (`MSD^BRATS001`). **Không commit dữ liệu vào repo** (AGENTS.md mục 3): tải về
ngoài repo (ví dụ `C:\Denny\mri\public_data`). File gốc là `Task01_BrainTumour.tar` 7,6 GB trên
`msd-for-monai.s3-us-west-2.amazonaws.com`; hỗ trợ HTTP Range nên chỉ cần lấy vài ca.

```powershell
.\.venv\Scripts\python tools\import_msd_brats.py --images <imagesTr> --case BRATS_001 --orthanc http://localhost:8042
.\.venv\Scripts\python tools\import_msd_brats.py --orthanc http://localhost:8042 --delete      # xóa các ca MSD đã nhập
```

**Gắn vào ca có sẵn của RIS** (để bấm "Xem ảnh" từ RIS sang OHIF là AI Panel chạy được): `--into-study <StudyInstanceUID>` thêm 4
chuỗi vào chính study đó trên Orthanc — giữ nguyên mã/tên bệnh nhân giả, ngày chụp và chuỗi sẵn có (không xóa gì), nối tiếp số
chuỗi. `--remove-from-study <uid>` gỡ lại đúng 4 chuỗi đã thêm (nhận qua `Manufacturer`; SEG do AI ghi và bản ghi trong `work/`
không bị xóa). Ca demo `…10000007` (BN2608650) và `…10000008` (BN2608680) đã được gắn BRATS_001 / BRATS_002 theo cách này.

Kết quả đo ngày 2026-11-30 trên RTX 2000 Ada (ROI 224×224×144, 8–14 s/ca), so với nhãn chuẩn của MSD (MSD: 1 phù, 2 hoại tử,
3 bắt thuốc; model: 1 hoại tử, 2 phù, 3 bắt thuốc — đã đổi cho khớp):

| Ca | Dice toàn u (WT) | Dice lõi u (TC) | Dice bắt thuốc (ET) | WT model / chuẩn |
|---|---|---|---|---|
| BRATS_001 | 0,898 | 0,970 | 0,897 | 132,0 / 111,7 mL |
| BRATS_002 | 0,927 | 0,886 | 0,890 | 68,3 / 63,1 mL |
| BRATS_003 | 0,918 | 0,923 | 0,923 | 169,7 / 173,9 mL |

**Đừng hiểu đây là kiểm chứng độc lập:** MSD là BraTS 2016/17, model huấn luyện trên BraTS 2023 (có thể chứa lại các ca này),
mới 3 ca, và Dice chỉ đo mức khớp với nhãn chuẩn chứ không nói gì về giá trị chẩn đoán. Số đo mL của model có thể lệch đáng kể
so với nhãn chuẩn (ca 1: +20 mL). Đường ống đã chạy đầu–cuối: PACS → GPU → SEG vào Orthanc (đọc lại được qua DICOMweb) → AI Panel
và overlay trong OHIF. Trước đó đã thử trên ca phantom (`tools/make_synthetic_study.py`, chỉ để kiểm tra đường ống).

## Giới hạn đã biết

- `confidence` = **xác suất trung bình của model trên vùng nó tự khoanh**, không phải độ tin cậy chẩn đoán đã hiệu chỉnh.
- SEG dạng BINARY: nếu `Rows×Columns` không chia hết cho 8, trình xem dùng dcmjs có thể đọc lệch bit (NeuroView né bằng
  cách đệm cột khi tự sinh ảnh — không làm được với ảnh máy chụp). Dịch vụ ghi cảnh báo trong `warnings`.
  Chưa kiểm hiển thị SEG trong OHIF `v4.12` của cụm (NeuroView dùng OHIF 3.14 đã vá).
- Chưa tự kích hoạt khi PACS nhận đủ ảnh (doc/11 mục 2 bước 1) — hiện bác sĩ bấm "Chạy phân tích AI".
- Không ghi `audit_log` của RIS (dịch vụ không có JWT bác sĩ) — cùng khoảng hở đã nêu ở `ai-panel/README.md` mục 6.
- Một job một lúc (xếp hàng); chưa có hủy job.

## Nguồn gốc mã

`neuroview/infer_brats.py`, `preprocess_dicom.py`, `tien_xu_ly.py` chép từ `Bo_ma_nguon_NeuroView/` (bản cài 1.2.1) —
chỉ đổi một dòng import ở `tien_xu_ly.py`. Luật chọn chuỗi, quy ước nhãn/màu/mã SNOMED của SEG giữ nguyên. **Không**
mang sang: vỏ Electron, OHIF đã vá (`ohif_tich_hop.patch`, `OHIF_tep_moi/`), PyInstaller, bản CPU, mã huấn luyện.
Phần mềm NeuroView ghi rõ là dùng cho nghiên cứu, **chưa được cấp phép làm công cụ chẩn đoán**.
