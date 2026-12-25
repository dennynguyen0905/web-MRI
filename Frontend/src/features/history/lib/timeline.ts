import { parsePayload } from '@/features/clinical/lib/snapshotEdit'
import { parseApiDate } from '@/shared/lib/format'
import type {
  ReportStatus, StudyStatus, TimelineClinical, TimelineEncounter, TimelineReport,
} from '@/shared/lib/types'

/**
 * Hàm THUẦN cho màn "Lịch sử khám" (IN-27): sắp xếp, gom theo tháng, đếm, chọn nội dung hiển thị.
 * Không gọi mạng, không dùng React — để test được riêng (`timeline.test.ts`).
 */

/** Câu hiển thị khi D34 ẩn phần lâm sàng của chỉ định (không phải lỗi). */
export const CLINICAL_RESTRICTED_MESSAGE = 'Chỉ định của bác sĩ khác — không có quyền xem thông tin lâm sàng'

const time = (iso: string | null | undefined): number => {
  const t = iso ? parseApiDate(iso).getTime() : Number.NaN
  return Number.isNaN(t) ? 0 : t
}

/** Mới nhất trước theo `orderedAt`; cùng thời điểm thì chỉ định có id lớn hơn lên trước. Không đổi mảng gốc. */
export function sortEncountersNewestFirst(encounters: readonly TimelineEncounter[]): TimelineEncounter[] {
  return [...encounters].sort((a, b) => time(b.orderedAt) - time(a.orderedAt) || b.orderId - a.orderId)
}

export interface MonthGroup {
  /** `yyyy-mm`, hoặc `unknown` khi không đọc được thời gian chỉ định. */
  key: string
  label: string
  encounters: TimelineEncounter[]
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** Gom theo tháng (giờ địa phương), tháng mới nhất trước; trong tháng cũng mới nhất trước. */
export function groupByMonth(encounters: readonly TimelineEncounter[]): MonthGroup[] {
  const groups: MonthGroup[] = []
  for (const e of sortEncountersNewestFirst(encounters)) {
    const t = time(e.orderedAt)
    const d = new Date(t)
    const key = t === 0 ? 'unknown' : `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`
    const label = t === 0 ? 'Không rõ thời gian' : `Tháng ${pad2(d.getMonth() + 1)}/${d.getFullYear()}`
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.encounters.push(e)
    else groups.push({ key, label, encounters: [e] })
  }
  return groups
}

/**
 * Ca có ảnh để mở không. Backend hỏi PACS và trả `has_image`: có giá trị thì tin nó (ca seed có `study_instance_uid` giả
 * thì PACS không có ảnh dù trạng thái đã chụp). Không có (PACS không trả lời, hoặc mock cũ) thì suy từ trạng thái:
 * T2 chỉ xảy ra khi có `study_instance_uid`, nên mọi trạng thái sau SCHEDULED (trừ hủy) coi như có ảnh.
 */
export function studyHasImage(status: StudyStatus, hasImage?: boolean | null): boolean {
  if (hasImage != null) return hasImage
  return status !== 'SCHEDULED' && status !== 'CANCELLED'
}

export interface TimelineStats {
  encounters: number
  studies: number
  inpatient: number
  outpatient: number
}

export function timelineStats(encounters: readonly TimelineEncounter[]): TimelineStats {
  return {
    encounters: encounters.length,
    studies: encounters.reduce((n, e) => n + e.studies.length, 0),
    inpatient: encounters.filter(e => e.patientClass === 'INPATIENT').length,
    outpatient: encounters.filter(e => e.patientClass === 'OUTPATIENT').length,
  }
}

export const REPORT_STATUS_META: Record<ReportStatus, { label: string; tone: 'gray' | 'blue' | 'green' | 'amber' }> = {
  DRAFT: { label: 'Bản nháp', tone: 'gray' },
  FINAL: { label: 'Chính thức', tone: 'blue' },
  APPROVED: { label: 'Đã duyệt', tone: 'green' },
  RETURNED: { label: 'Bị trả lại', tone: 'amber' },
}

const blank = (v: string | null | undefined) => v == null || v.trim() === ''

/** Các mục chi tiết của báo cáo (kết luận hiển thị riêng, luôn thấy); mục trống thì bỏ. */
export function reportDetailSections(report: TimelineReport): { label: string; value: string }[] {
  const all: [string, string | null][] = [
    ['Kỹ thuật', report.technique],
    ['Mô tả', report.findings],
    ['Chẩn đoán', report.diagnosis],
    ['Khuyến nghị', report.recommendation],
  ]
  return all.filter(([, v]) => !blank(v)).map(([label, value]) => ({ label, value: value!.trim() }))
}

/** "Buồng 204 · Giường 204.1"; ngoại trú (không có buồng/giường) thì `null`. */
export function bedLabel(encounter: Pick<TimelineEncounter, 'room' | 'bed'>): string | null {
  const parts = [
    blank(encounter.room) ? null : `Buồng ${encounter.room}`,
    blank(encounter.bed) ? null : `Giường ${encounter.bed}`,
  ].filter((p): p is string => p != null)
  return parts.length > 0 ? parts.join(' · ') : null
}

export function encounterAnchorId(orderId: number): string {
  return `timeline-encounter-${orderId}`
}

/** Phần lâm sàng của một lần khám đã đọc từ payload, kèm cờ "không có gì để hiện". */
export function readClinical(clinical: TimelineClinical) {
  const parsed = parsePayload(clinical.payload)
  const empty =
    Object.keys(parsed.overview).length === 0
    && parsed.labs.length === 0
    && parsed.functional.length === 0
    && parsed.drugs.length === 0
    && parsed.surgery.length === 0
  return { ...parsed, empty }
}
