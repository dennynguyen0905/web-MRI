/**
 * Nhãn hiển thị cho `identity_conflict.field_name` và cách đọc giá trị thô.
 *
 * `field_name` là **tên cột DB** (`doc/02-erd.md` mục 4.1), do backend ghi vào; Frontend chỉ dịch
 * sang nhãn tiếng Việt. Danh sách trường áp dụng được tự động đúng bằng danh sách backend nhận
 * (`IdentityConflictServiceImpl.applyFieldValue`): thêm trường mới ở backend thì thêm ở đây,
 * trường lạ vẫn hiện (nguyên tên cột) chứ không làm trắng bảng.
 */
import type { ConflictResolution, ConflictSource } from '@/shared/lib/types'

export const CONFLICT_FIELD_LABELS: Record<string, string> = {
  patient_code: 'Mã bệnh nhân',
  full_name: 'Họ tên',
  date_of_birth: 'Ngày sinh',
  gender: 'Giới tính',
  social_insurance_no: 'Số BHXH',
  phone: 'Điện thoại',
  address: 'Địa chỉ',
}

/** Các trường backend áp được tự động khi chọn `TAKE_HIS` / `MANUAL_EDIT`. */
export const APPLICABLE_FIELDS = Object.keys(CONFLICT_FIELD_LABELS)

export const conflictFieldLabel = (fieldName: string): string =>
  CONFLICT_FIELD_LABELS[fieldName] ?? fieldName

/** Giới tính lưu dạng mã `M|F|O|U`; các trường khác hiện nguyên văn. */
export function conflictValueLabel(fieldName: string, raw: string | null): string {
  if (raw == null || raw === '') return '—'
  if (fieldName !== 'gender') return raw
  const map: Record<string, string> = { M: 'Nam', F: 'Nữ', O: 'Khác', U: 'Không rõ' }
  return map[raw.toUpperCase()] ?? raw
}

export const RESOLUTION_META: Record<ConflictResolution, { label: string; tone: 'amber' | 'green' | 'blue' | 'gray' }> = {
  PENDING: { label: 'Chờ xử lý', tone: 'amber' },
  KEEP_RIS: { label: 'Giữ dữ liệu RIS', tone: 'gray' },
  TAKE_HIS: { label: 'Lấy dữ liệu HIS', tone: 'green' },
  MANUAL_EDIT: { label: 'Nhập tay', tone: 'blue' },
}

export const SOURCE_LABELS: Record<ConflictSource, string> = {
  HIS: 'So với HIS',
  MANUAL: 'Người dùng sửa tay',
}
