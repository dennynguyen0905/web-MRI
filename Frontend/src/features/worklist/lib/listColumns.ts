import { formatAge, formatDateTime, formatDob, genderLabel } from '@/shared/lib/format'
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
