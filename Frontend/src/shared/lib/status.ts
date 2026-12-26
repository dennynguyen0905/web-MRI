import type { StatusCounts, StudyStatus, WorklistTab } from './types'

export interface StatusMeta {
  key: StudyStatus
  label: string
  color: string
  bg: string
  /** Hình dáng chấm trạng thái (`StatusGlyph`). */
  shape: 'clock' | 'dot' | 'ring' | 'check' | 'square' | 'cross'
}

/** Nhãn tiếng Việt cho 7 mã trạng thái của ERD (`doc/02-erd.md` mục 4.5). */
export const STATUS_META: Record<StudyStatus, StatusMeta> = {
  SCHEDULED: { key: 'SCHEDULED', label: 'Chờ thực hiện', color: 'var(--color-st-cho)', bg: '#f3f4f6', shape: 'clock' },
  UNREAD: { key: 'UNREAD', label: 'Chưa đọc', color: 'var(--color-st-chuadoc)', bg: '#fdecec', shape: 'square' },
  READING: { key: 'READING', label: 'Đang đọc', color: 'var(--color-st-dangdoc)', bg: '#e8f0fe', shape: 'dot' },
  READ: { key: 'READ', label: 'Đọc xong', color: 'var(--color-st-docxong)', bg: '#e3f5f9', shape: 'dot' },
  APPROVING: { key: 'APPROVING', label: 'Đang duyệt', color: 'var(--color-st-dangduyet)', bg: '#fdf4e3', shape: 'ring' },
  APPROVED: { key: 'APPROVED', label: 'Duyệt xong', color: 'var(--color-st-duyetxong)', bg: '#e6f5ef', shape: 'check' },
  CANCELLED: { key: 'CANCELLED', label: 'Đã hủy', color: 'var(--color-st-huy)', bg: '#f3f4f6', shape: 'cross' },
}

export const STATUS_ORDER: StudyStatus[] = [
  'SCHEDULED', 'UNREAD', 'READING', 'READ', 'APPROVING', 'APPROVED', 'CANCELLED',
]

/** Một tab của thanh lọc worklist: tên hiển thị + các trạng thái gửi lên `GET /studies` (`status`). */
export interface WorklistTabDef {
  key: WorklistTab
  label: string
  /** Rỗng nghĩa là không lọc theo trạng thái (tab "Tất cả"). */
  statuses: StudyStatus[]
  /** Giảm độ nổi bật (tab "Đã hủy") để tránh bấm nhầm. */
  muted?: boolean
}

/**
 * Năm tab của worklist — nguồn duy nhất cho nhãn, thứ tự hiển thị và danh sách trạng thái của từng tab.
 * Bốn tab sau "Tất cả" chia 7 trạng thái của ERD (`doc/02-erd.md` mục 4.5) thành các nhóm không chồng nhau:
 * - "Chờ chụp / Chờ đọc": việc cần xử lý sớm — chờ thực hiện, chưa đọc hoặc đang đọc.
 * - "Đang duyệt": bác sĩ đã đọc xong, chờ duyệt kết quả.
 * - "Duyệt xong": đã hoàn tất, phát hành kết quả.
 * - "Đã hủy": hủy chỉ định / hủy thực hiện.
 * Frontend chỉ gửi danh sách `status`, không gửi `tab` (backend `WorklistFilterSupport.resolveStatuses`).
 */
export const WORKLIST_TABS: WorklistTabDef[] = [
  { key: 'ALL', label: 'Tất cả', statuses: [] },
  { key: 'ACTION', label: 'Chờ chụp / Chờ đọc', statuses: ['SCHEDULED', 'UNREAD', 'READING'] },
  { key: 'REVIEW', label: 'Đang duyệt', statuses: ['READ', 'APPROVING'] },
  { key: 'APPROVED', label: 'Duyệt xong', statuses: ['APPROVED'] },
  { key: 'CANCELLED', label: 'Đã hủy', statuses: ['CANCELLED'], muted: true },
]

function tabDef(tab: WorklistTab): WorklistTabDef {
  return WORKLIST_TABS.find(t => t.key === tab)!
}

/** Nhãn hiển thị của một tab. */
export function tabLabel(tab: WorklistTab): string {
  return tabDef(tab).label
}

/** Trạng thái gửi lên API cho một tab; `[]` (tab "Tất cả") nghĩa là không lọc trạng thái. */
export function tabStatuses(tab: WorklistTab): StudyStatus[] {
  return tabDef(tab).statuses
}

/** Tab trạng thái (không tính "Tất cả") chứa một trạng thái — mỗi trạng thái nằm đúng một tab. */
export function tabOfStatus(status: StudyStatus): Exclude<WorklistTab, 'ALL'> {
  return WORKLIST_TABS.find(t => t.key !== 'ALL' && t.statuses.includes(status))!.key as Exclude<WorklistTab, 'ALL'>
}

/** Số ca trên nhãn tab: "Tất cả" = tổng; các tab khác = tổng số ca của các trạng thái thuộc tab. */
export function tabCount(tab: WorklistTab, counts: StatusCounts | null | undefined): number {
  if (!counts) return 0
  if (tab === 'ALL') return counts.total
  return tabStatuses(tab).reduce((sum, s) => sum + (counts.byStatus[s] ?? 0), 0)
}

export function isStudyStatus(value: string): value is StudyStatus {
  return value in STATUS_META
}
