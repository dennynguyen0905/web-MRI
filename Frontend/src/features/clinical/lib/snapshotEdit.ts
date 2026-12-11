import type { ClinicalSnapshotDto, ClinicalSnapshotUpdateDto } from '@/shared/api/dto'

/**
 * Kiểu và hàm THUẦN cho việc sửa thông tin lâm sàng (`clinical_snapshot`, V15). Không gọi mạng, không dùng
 * React — để test được riêng. Các giới hạn dưới đây **chép đúng** `ClinicalSnapshotUpdateRequest` của backend
 * (backend vẫn kiểm lại; kiểm ở đây chỉ để báo lỗi sớm cho người dùng).
 */

export type SnapshotSource = 'SEED' | 'HIS' | 'MANUAL'

export interface LabRow { stt: number; ten: string; trang_thai: string }
export interface DrugRow { ten: string; so_luong: number; don_vi: string }
export interface SurgeryRow { ten: string; ngay: string | null; ghi_chu: string | null }
export interface FunctionalRow { ten_dich_vu: string; ket_qua: string }

/** 5 tab lâm sàng trong `clinical_snapshot.payload` (`doc/01-scope.md` mục 3.3) + metadata phiên bản. */
export interface ClinicalSnapshot {
  orderId: number
  source: SnapshotSource
  fetchedAt: string
  /** Phiên bản hiện hành; 0 nghĩa là chỉ định chưa có dữ liệu lâm sàng (sẽ tạo mới khi lưu). */
  versionNo: number
  updatedAt: string | null
  updatedBy: string | null
  overview: Record<string, string>
  labs: LabRow[]
  /** Tab 3 lấy từ dịch vụ/báo cáo của RIS, không sửa ở đây; chỉ giữ lại để hiển thị lịch sử. */
  functional: FunctionalRow[]
  drugs: DrugRow[]
  surgery: SurgeryRow[]
}

/** Bốn phần sửa được. Tab 3 (functional) không nằm trong đó. */
export type EditableSection = 'overview' | 'labs' | 'drugs' | 'surgery'

export interface ClinicalEdit {
  overview: Record<string, string>
  labs: { ten: string; trang_thai: string }[]
  drugs: DrugRow[]
  surgery: SurgeryRow[]
}

export const LAB_STATUSES = ['Bình thường', 'Tăng', 'Giảm', 'Chờ kết quả'] as const
export const DRUG_UNITS = ['viên', 'gói', 'chai', 'lọ', 'ống', 'bình'] as const

/** Gợi ý tên mục của tab "Tổng quan khám" — chính là các mục dữ liệu mẫu đang dùng. */
export const OVERVIEW_SUGGESTIONS = [
  'Lý do khám', 'Bệnh sử', 'Tiền sử', 'Dị ứng', 'Huyết áp', 'Nhịp tim', 'Nhiệt độ', 'Nhịp thở', 'SpO2',
  'Cân nặng / Chiều cao', 'Khám lâm sàng', 'Chẩn đoán phiếu khám', 'Khoa khám', 'Hướng xử trí',
] as const

export const LIMITS = {
  overviewEntries: 40, overviewKey: 100, overviewValue: 2000,
  labs: 100, labName: 300, labStatus: 30,
  drugs: 100, drugName: 200, drugUnit: 30, drugQtyMax: 10000,
  surgery: 50, surgeryName: 300, surgeryNote: 1000,
  changeNote: 500,
} as const

export const SOURCE_LABEL: Record<SnapshotSource, string> = {
  SEED: 'Dữ liệu mẫu',
  HIS: 'Từ HIS',
  MANUAL: 'Nhập tay trong RIS',
}

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
const text = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))
const textOrNull = (v: unknown): string | null => {
  const s = text(v).trim()
  return s === '' ? null : s
}

/** Đọc payload JSON (có thể thiếu khóa) thành các phần có kiểu. Dùng chung cho bản hiện hành và bản cũ. */
export function parsePayload(p: Record<string, unknown> | null | undefined) {
  const payload = p ?? {}
  const overviewRaw = payload.overview
  const overview: Record<string, string> = {}
  if (overviewRaw && typeof overviewRaw === 'object' && !Array.isArray(overviewRaw)) {
    for (const [k, v] of Object.entries(overviewRaw as Record<string, unknown>)) overview[k] = text(v)
  }
  return {
    overview,
    labs: arr<Record<string, unknown>>(payload.labs).map((l, i): LabRow => ({
      stt: Number(l.stt) || i + 1, ten: text(l.ten), trang_thai: text(l.trang_thai),
    })),
    functional: arr<Record<string, unknown>>(payload.functional).map((f): FunctionalRow => ({
      ten_dich_vu: text(f.ten_dich_vu), ket_qua: text(f.ket_qua),
    })),
    drugs: arr<Record<string, unknown>>(payload.drugs).map((d): DrugRow => ({
      ten: text(d.ten), so_luong: Number(d.so_luong) || 0, don_vi: text(d.don_vi),
    })),
    surgery: arr<Record<string, unknown>>(payload.surgery).map((s): SurgeryRow => ({
      ten: text(s.ten), ngay: textOrNull(s.ngay), ghi_chu: textOrNull(s.ghi_chu),
    })),
  }
}

export function toClinicalSnapshot(dto: ClinicalSnapshotDto): ClinicalSnapshot {
  return {
    orderId: dto.order_id,
    source: dto.source,
    fetchedAt: dto.fetched_at,
    versionNo: dto.version_no ?? 1,
    updatedAt: dto.updated_at ?? null,
    updatedBy: dto.updated_by ?? null,
    ...parsePayload(dto.payload),
  }
}

/** Snapshot trống cho chỉ định chưa có dữ liệu lâm sàng (`versionNo = 0` → backend tạo mới). */
export function emptySnapshot(orderId: number): ClinicalSnapshot {
  return {
    orderId, source: 'MANUAL', fetchedAt: '', versionNo: 0, updatedAt: null, updatedBy: null,
    overview: {}, labs: [], functional: [], drugs: [], surgery: [],
  }
}

/** Bốn phần sửa được của một snapshot (để dựng body hoặc khôi phục một phiên bản cũ). */
export function editableOf(s: Pick<ClinicalSnapshot, 'overview' | 'labs' | 'drugs' | 'surgery'>): ClinicalEdit {
  return {
    overview: { ...s.overview },
    labs: s.labs.map(l => ({ ten: l.ten, trang_thai: l.trang_thai })),
    drugs: s.drugs.map(d => ({ ...d })),
    surgery: s.surgery.map(r => ({ ...r })),
  }
}

/**
 * Body của PUT: bốn phần của `base` (phiên bản người dùng đang xem), phần nào có trong `patch` thì thay.
 * `base_version` lấy từ `base.versionNo` để backend phát hiện sửa chồng.
 */
export function buildUpdateBody(
  base: ClinicalSnapshot,
  patch: Partial<ClinicalEdit>,
  changeNote?: string | null,
): ClinicalSnapshotUpdateDto {
  const merged = { ...editableOf(base), ...patch }
  const note = changeNote?.trim()
  return {
    base_version: base.versionNo,
    overview: merged.overview,
    labs: merged.labs.map(l => ({ ten: l.ten, trang_thai: l.trang_thai })),
    drugs: merged.drugs.map(d => ({ ten: d.ten, so_luong: d.so_luong, don_vi: d.don_vi })),
    surgery: merged.surgery.map(r => ({ ten: r.ten, ngay: r.ngay, ghi_chu: r.ghi_chu })),
    change_note: note ? note : null,
  }
}

/* ------------------------------------------------------------------ chuẩn hóa + kiểm tra form */

export type Normalized<T> = { ok: true; value: T } | { ok: false; error: string }
const fail = <T>(error: string): Normalized<T> => ({ ok: false, error })

/** Dòng chưa nhập gì (người dùng bấm "Thêm dòng" rồi bỏ) thì bỏ qua thay vì báo lỗi. */
const blank = (...v: (string | null | undefined)[]) => v.every(x => !x || x.trim() === '')

export function normalizeOverview(entries: { key: string; value: string }[]): Normalized<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const [i, e] of entries.entries()) {
    const key = e.key.trim()
    const value = e.value.trim()
    if (blank(key, value)) continue
    if (!key) return fail(`Mục ${i + 1}: thiếu tên mục.`)
    if (!value) continue // có tên nhưng chưa có nội dung: backend cũng bỏ, nên bỏ luôn ở đây
    if (key.length > LIMITS.overviewKey) return fail(`Mục "${key.slice(0, 20)}…": tên dài quá ${LIMITS.overviewKey} ký tự.`)
    if (value.length > LIMITS.overviewValue) return fail(`Mục "${key}": nội dung dài quá ${LIMITS.overviewValue} ký tự.`)
    if (key in out) return fail(`Tên mục "${key}" bị trùng.`)
    out[key] = value
  }
  if (Object.keys(out).length > LIMITS.overviewEntries) return fail(`Tối đa ${LIMITS.overviewEntries} mục.`)
  return { ok: true, value: out }
}

export function normalizeLabs(rows: { ten: string; trang_thai: string }[]): Normalized<{ ten: string; trang_thai: string }[]> {
  const out: { ten: string; trang_thai: string }[] = []
  for (const [i, r] of rows.entries()) {
    const ten = r.ten.trim()
    const trang = r.trang_thai.trim()
    if (blank(ten) && (blank(trang) || trang === LAB_STATUSES[0])) continue
    if (!ten) return fail(`Xét nghiệm ${i + 1}: thiếu tên.`)
    if (ten.length > LIMITS.labName) return fail(`Xét nghiệm ${i + 1}: tên dài quá ${LIMITS.labName} ký tự.`)
    if (!trang) return fail(`Xét nghiệm ${i + 1}: thiếu trạng thái.`)
    out.push({ ten, trang_thai: trang })
  }
  if (out.length > LIMITS.labs) return fail(`Tối đa ${LIMITS.labs} xét nghiệm.`)
  return { ok: true, value: out }
}

export function normalizeDrugs(rows: { ten: string; so_luong: string; don_vi: string }[]): Normalized<DrugRow[]> {
  const out: DrugRow[] = []
  for (const [i, r] of rows.entries()) {
    const ten = r.ten.trim()
    const donVi = r.don_vi.trim()
    const qtyText = r.so_luong.trim()
    if (blank(ten, qtyText, donVi)) continue
    if (!ten) return fail(`Dòng thuốc ${i + 1}: thiếu tên.`)
    if (ten.length > LIMITS.drugName) return fail(`Dòng thuốc ${i + 1}: tên dài quá ${LIMITS.drugName} ký tự.`)
    const qty = Number(qtyText)
    if (!qtyText || !Number.isInteger(qty) || qty < 1 || qty > LIMITS.drugQtyMax) {
      return fail(`Dòng thuốc ${i + 1}: số lượng phải là số nguyên từ 1 đến ${LIMITS.drugQtyMax}.`)
    }
    if (!donVi) return fail(`Dòng thuốc ${i + 1}: thiếu đơn vị.`)
    if (donVi.length > LIMITS.drugUnit) return fail(`Dòng thuốc ${i + 1}: đơn vị dài quá ${LIMITS.drugUnit} ký tự.`)
    out.push({ ten, so_luong: qty, don_vi: donVi })
  }
  if (out.length > LIMITS.drugs) return fail(`Tối đa ${LIMITS.drugs} dòng thuốc/vật tư.`)
  return { ok: true, value: out }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function normalizeSurgery(rows: { ten: string; ngay: string; ghi_chu: string }[]): Normalized<SurgeryRow[]> {
  const out: SurgeryRow[] = []
  for (const [i, r] of rows.entries()) {
    const ten = r.ten.trim()
    const ngay = r.ngay.trim()
    const ghiChu = r.ghi_chu.trim()
    if (blank(ten, ngay, ghiChu)) continue
    if (!ten) return fail(`Dòng ${i + 1}: thiếu tên phẫu thuật/thủ thuật.`)
    if (ten.length > LIMITS.surgeryName) return fail(`Dòng ${i + 1}: tên dài quá ${LIMITS.surgeryName} ký tự.`)
    if (ngay && (!ISO_DATE.test(ngay) || Number.isNaN(Date.parse(ngay)))) return fail(`Dòng ${i + 1}: ngày không hợp lệ.`)
    if (ghiChu.length > LIMITS.surgeryNote) return fail(`Dòng ${i + 1}: ghi chú dài quá ${LIMITS.surgeryNote} ký tự.`)
    out.push({ ten, ngay: ngay || null, ghi_chu: ghiChu || null })
  }
  if (out.length > LIMITS.surgery) return fail(`Tối đa ${LIMITS.surgery} dòng phẫu thuật/thủ thuật.`)
  return { ok: true, value: out }
}

export function checkChangeNote(note: string): string | null {
  return note.trim().length > LIMITS.changeNote ? `Ghi chú dài quá ${LIMITS.changeNote} ký tự.` : null
}
