import { formatAge, formatDate, formatDateTime, formatDob, genderLabel, parseApiDate } from '@/shared/lib/format'
import { STATUS_META, tabLabel } from '@/shared/lib/status'
import type { WorklistRow, WorklistTab } from '@/shared/lib/types'

/**
 * Cột của danh sách ca chụp khi IN và khi TẢI file Word — một nguồn duy nhất, để hai bản ra cùng nội dung.
 * Cột Tuổi dùng `formatAge` (`~68` khi `dob_precision != DAY`, `—` khi chưa có ngày sinh, không ra `0`).
 */
export interface ListColumn {
  header: string
  /** Căn giữa (STT, Tuổi, Giới). */
  center?: boolean
  /** In đậm (Họ tên). */
  bold?: boolean
  /** Độ rộng tương đối (tổng các cột = 100). */
  width: number
  value: (row: WorklistRow, index: number) => string
}

const dash = (v: string | number | null | undefined): string => (v == null || v === '' ? '—' : String(v))

export const LIST_COLUMNS: ListColumn[] = [
  { header: 'STT', center: true, width: 4, value: (_r, i) => String(i + 1) },
  { header: 'Mã BN', width: 8, value: r => dash(r.patient.patientCode) },
  { header: 'Họ tên', bold: true, width: 11, value: r => dash(r.patient.fullName) },
  { header: 'Ngày sinh', width: 7, value: r => dash(formatDob(r.patient.dateOfBirth, r.patient.dobPrecision)) },
  { header: 'Tuổi', center: true, width: 4, value: r => dash(formatAge(r.patient)) },
  { header: 'Giới', center: true, width: 4, value: r => dash(genderLabel(r.patient.gender)) },
  { header: 'Mã phiếu', width: 9, value: r => dash(r.order.orderCode) },
  { header: 'Chỉ định', width: 11, value: r => dash(r.service.name) },
  { header: 'Bộ phận chụp', width: 6, value: r => dash(r.service.bodyPart) },
  { header: 'Bác sĩ chỉ định', width: 9, value: r => dash(r.order.orderingDoctorName) },
  {
    header: 'Chẩn đoán / Kết luận', width: 13,
    value: r => dash(r.reportSummary?.conclusion ?? r.order.clinicalDiagnosis),
  },
  { header: 'Trạng thái', width: 6, value: r => dash(STATUS_META[r.study.status]?.label ?? r.study.status) },
  { header: 'TG lên lịch', width: 8, value: r => dash(formatDateTime(r.study.scheduledAt)) },
]

/**
 * Phạm vi của một lần in / tải: một tab worklist (theo bộ lọc đang xem), hoặc `EVERYTHING` — menu ADMIN
 * "In/Tải toàn bộ danh sách", bỏ qua mọi bộ lọc.
 */
export type ListScope = WorklistTab | 'EVERYTHING'

/** Nhãn phạm vi danh sách: `Tab <tên tab>` hoặc `Toàn bộ danh sách`. */
export function listScopeLabel(scope: ListScope): string {
  return scope === 'EVERYTHING' ? 'Toàn bộ danh sách' : `Tab ${tabLabel(scope)}`
}

/** Khoảng thời gian đang lọc ở thanh trên worklist (`dateFrom`/`dateTo` dạng `yyyy-MM-dd`, rỗng = không giới hạn). */
export interface ListPeriod {
  dateFrom: string
  dateTo: string
}

/**
 * Hai dòng tóm tắt đặt ngay trên bảng (bản in và file Excel): số bệnh nhân khác nhau trong danh sách (một bệnh nhân
 * có nhiều ca chỉ tính một) và khoảng thời gian chụp (giờ lên lịch), có giờ phút. Khoảng thời gian lấy từ bộ lọc ngày (trọn ngày); ô nào
 * bộ lọc để trống thì lấy mốc sớm nhất / muộn nhất của chính các dòng đang có; không có dòng nào thì ghi `—`.
 */
export function listSummary(rows: WorklistRow[], period?: ListPeriod): {
  patientCount: number
  periodText: string
} {
  const times = rows
    .map(r => r.study.scheduledAt)
    .filter(Boolean)
    .map(t => parseApiDate(t).getTime())
    .filter(t => !Number.isNaN(t))
  // Có bộ lọc ngày: ghi trọn ngày (00:00 → 23:59). Để trống: lấy giờ phút thật của ca sớm nhất / muộn nhất.
  const edge = (pick: (t: number[]) => number) => (times.length ? formatDateTime(new Date(pick(times)).toISOString()) : '—')
  const from = period?.dateFrom ? `${formatDate(period.dateFrom)} 00:00` : edge(t => Math.min(...t))
  const to = period?.dateTo ? `${formatDate(period.dateTo)} 23:59` : edge(t => Math.max(...t))
  return {
    patientCount: new Set(rows.map(r => r.patient.id)).size,
    periodText: `Thời gian chụp từ ${from} đến ${to}`,
  }
}
