/**
 * Luật nhận file ảnh cho ca chụp MRI, dùng chung cho ô chọn file và vùng kéo–thả.
 *
 * Vào PACS thì chỉ có DICOM (`doc/07-pacs-dicom.md` mục 2), nên file chia làm ba nhóm:
 *
 *  1. **DICOM** (và `.zip` chứa DICOM) — gửi thẳng lên;
 *  2. **NIfTI** (`.nii`, `.nii.gz`) — định dạng của các bộ ảnh MRI nghiên cứu dùng cho phần AI
 *     (BraTS…). RIS **chuyển sang DICOM ngay trong trình duyệt** rồi mới gửi (`niftiToDicom.ts`);
 *     tag định danh lấy từ hồ sơ RIS vì NIfTI không có;
 *  3. **còn lại** — từ chối kèm lý do cụ thể ở `rejectReason`, không chỉ "file không hợp lệ" (riêng file
 *     không khớp đuôi nào thì còn được đọc magic `DICM` rồi mới quyết, xem `classifyByName`).
 *
 * Các định dạng ảnh y tế khác (ANALYZE, MINC, PAR/REC, NRRD, MetaImage) vẫn từ chối: mỗi định dạng
 * cần một bộ đọc riêng, và cách thường làm là đổi sang NIfTI trước (bằng `dcm2niix`, 3D Slicer…).
 */

/** Phần mở rộng của một file DICOM đơn lẻ (thường gặp ở máy MRI và máy ghi đĩa). */
const DICOM_EXTENSIONS = ['.dcm', '.dicom', '.dic', '.dcm30', '.ima', '.img.dcm']

/** File nén chứa cả một chuỗi/ca — backend bung rồi đẩy từng file sang PACS (.zip lớn thì trình duyệt bung trước). */
const ARCHIVE_EXTENSIONS = ['.zip']

/** NIfTI — nhận được, nhưng phải chuyển sang DICOM trước khi gửi. */
const NIFTI_EXTENSIONS = ['.nii', '.nii.gz']

/**
 * Định dạng ảnh MRI **không** phải DICOM và **không** chuyển đổi được tại đây: nhận diện riêng để
 * báo lý do cụ thể thay vì "file không hợp lệ".
 */
const NON_DICOM_MRI_EXTENSIONS: Record<string, string> = {
  '.mgz': 'FreeSurfer MGZ',
  '.mgh': 'FreeSurfer MGH',
  '.mnc': 'MINC',
  '.hdr': 'ANALYZE',
  '.par': 'Philips PAR/REC',
  '.rec': 'Philips PAR/REC',
  '.nrrd': 'NRRD',
  '.mha': 'MetaImage',
  '.mhd': 'MetaImage',
}

const PICTURE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.bmp', '.tif', '.tiff', '.gif', '.webp']

/** Giá trị cho `accept` của `<input type="file">`. */
export const IMAGE_UPLOAD_ACCEPT = [
  ...DICOM_EXTENSIONS,
  ...NIFTI_EXTENSIONS,
  ...ARCHIVE_EXTENSIONS,
  'application/dicom',
  'application/zip',
].join(',')

/**
 * Giới hạn một file. Để rộng vì một thể tích NIfTI là **một** file lớn (BraTS 4D float32 cỡ
 * 130–150 MB), khác DICOM vốn chia thành hàng trăm file nhỏ.
 */
export const MAX_FILE_BYTES = 1024 * 1024 * 1024

/** Tổng dung lượng một lần tải lên — khớp giới hạn body của nginx/backend (2 GB). */
export const MAX_TOTAL_BYTES = 2 * 1024 * 1024 * 1024

/**
 * Số file tối đa một lần chọn. Một ca MRI thường chỉ vài trăm đến vài nghìn lát cắt; chọn cả thư mục
 * mã nguồn hay ổ đĩa (hàng chục nghìn file) gần như chắc chắn là chọn nhầm — chặn sớm kèm lời nhắc
 * thay vì để trình duyệt đứng hình khi dựng danh sách.
 */
export const MAX_FILES_PER_PICK = 5000

/** Thư mục không bao giờ chứa ảnh của ca chụp — bỏ qua khi người dùng chọn cả thư mục cha. */
const IGNORED_DIRECTORIES = new Set([
  'node_modules', '.git', '.svn', '.hg', '.idea', '.vscode', '__pycache__', 'dist', 'build',
])

/**
 * `true` nếu file nằm trong một thư mục công cụ/mã nguồn (ví dụ `node_modules`). Chỉ có nghĩa khi file
 * đến từ ô "Chọn cả thư mục" (`webkitRelativePath` khác rỗng); file chọn lẻ luôn trả `false`.
 */
export function isIgnoredPath(file: File): boolean {
  const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath ?? ''
  if (!relative) return false
  // Bỏ phần tử cuối (tên file) — chỉ xét các thư mục chứa nó.
  return relative.split('/').slice(0, -1).some(segment => IGNORED_DIRECTORIES.has(segment))
}

export type FileKind = 'DICOM' | 'NIFTI' | 'ARCHIVE' | 'UNKNOWN'

const lower = (name: string) => name.toLowerCase()

const endsWithAny = (name: string, list: string[]) => list.some(ext => lower(name).endsWith(ext))

/**
 * Phân loại theo **tên file**. Máy MRI và máy ghi đĩa rất hay xuất file DICOM **không có phần
 * mở rộng** (ví dụ `IM_0001`, `I10`, `1.2.840…`), nên tên không khớp gì cũng vẫn trả `UNKNOWN`
 * chứ không bị loại ngay: quyết định cuối cùng dựa vào magic `DICM` đọc từ nội dung file
 * (`hasDicmMagic` trong `dicom.ts`).
 */
export function classifyByName(name: string): FileKind {
  if (endsWithAny(name, DICOM_EXTENSIONS)) return 'DICOM'
  if (endsWithAny(name, NIFTI_EXTENSIONS)) return 'NIFTI'
  if (endsWithAny(name, ARCHIVE_EXTENSIONS)) return 'ARCHIVE'
  return 'UNKNOWN'
}

export const isArchive = (name: string) => endsWithAny(name, ARCHIVE_EXTENSIONS)

export const isNifti = (name: string) => endsWithAny(name, NIFTI_EXTENSIONS)

/**
 * Lý do loại một file **trước khi** đọc nội dung, hoặc `null` nếu còn phải đọc magic mới biết.
 * Tách riêng để thông báo nói đúng việc người dùng cần làm.
 */
export function rejectReason(file: File): string | null {
  const name = lower(file.name)

  if (file.size === 0) return 'File rỗng (0 byte)'
  if (file.size > MAX_FILE_BYTES) {
    return `File lớn hơn ${formatBytes(MAX_FILE_BYTES)} — tách thành nhiều lần tải hoặc nén thành .zip theo chuỗi`
  }
  // NIfTI nhận được: chuyển sang DICOM trong trình duyệt trước khi gửi (xem `niftiToDicom.ts`).
  if (isNifti(name)) return null

  for (const [ext, label] of Object.entries(NON_DICOM_MRI_EXTENSIONS)) {
    if (name.endsWith(ext)) {
      return `Định dạng ${label} không đưa trực tiếp vào PACS được — chuyển sang DICOM (.dcm) trước`
    }
  }
  if (endsWithAny(name, PICTURE_EXTENSIONS)) {
    return 'Ảnh thường (PNG/JPEG) không có tag định danh DICOM nên PACS không nối được về ca chụp'
  }
  if (name.endsWith('.pdf')) return 'PDF không phải ảnh DICOM — dùng mục Báo cáo để lưu kết quả văn bản'
  if (name.endsWith('.rar') || name.endsWith('.7z') || name.endsWith('.tar') || name.endsWith('.gz')) {
    return 'Chỉ nhận file nén dạng .zip (PACS đọc trực tiếp .zip chứa DICOM)'
  }
  return null
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i++
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[i]}`
}
