/**
 * Mock server chạy ngay trong trình duyệt. Cài đúng interface `HttpClient` nên khi backend
 * sẵn sàng chỉ cần đổi `VITE_API_MODE=live` là chạy thật, không sửa component hay hook.
 *
 * Đường dẫn, tham số và hình dạng phản hồi bám `doc/api/openapi.yaml`.
 */
import { ApiError, type HttpClient, type HttpRequest, type HttpUploadRequest, type QueryValue } from '../http'
import type {
  AdminBedOverviewDto, AdminDepartmentDto, AdminDeviceDto, AdminRoomOverviewDto, AdminServiceItemDto,
  AdminUserDto, AuditActionDto, AuditEntityTypeDto, AuditLogDto, BedAssignmentDto, BedDto, ClinicalSnapshotDto,
  WardBedDto, WardDto, WardRoomDto,
  ClinicalSnapshotUpdateDto, ClinicalSnapshotVersionDto, ClinicalSnapshotVersionSummaryDto,
  IdentityConflictDto, LoginResponseDto, PageDto, PatientTimelineDto, PatientTimelineEncounterDto, ReportDto,
  ReportWriteDto, RoomDto, StatusCountsDto, StatusHistoryEntryDto, StudyDto, StudyImageUploadResultDto,
  TransitionRequestDto, TransitionResultDto, WorklistRowDto,
} from '../dto'
import { MAGIC_BYTES, hasDicmMagic, readFileHead } from '@/shared/lib/dicom'
import { isArchive } from '@/shared/lib/dicomFiles'
import { isSamePerson, normalizePhone, samePhone } from '@/shared/lib/patientDuplicate'
import { bedBelongsToRoom, floorOf, isValidBedCode, isValidRoomCode } from '@/shared/lib/roomBed'
import { TRANSITIONS } from '@/shared/lib/stateMachine'
import { getSystemConfig, resolveUrlForActiveHost } from '@/shared/lib/systemConfig'
import type { Modality, RoleCode, StudyStatus } from '@/shared/lib/types'
import {
  AUDIT_LOGS, BED_ASSIGNMENTS, BEDS, CLINICAL_SNAPSHOTS, DEMO_PASSWORD, DEPARTMENTS, DEVICES,
  IDENTITY_CONFLICTS, IMAGING_ORDERS, PATIENTS, REPORTS, ROOMS, SERVICE_ITEMS, STATUS_HISTORY, STUDIES, USERS,
  userRef,
  type MockBed, type MockRoom,
} from './seed'

/** Độ trễ giả để giao diện lộ ra trạng thái đang tải, giống gọi mạng thật. */
const LATENCY_MS = 120

const delay = () => new Promise<void>(resolve => setTimeout(resolve, LATENCY_MS))

/* --------------------------------------------------------------- Trạng thái */

// Bản sao có thể sửa: thao tác trong phiên (tạo bệnh nhân, chuyển trạng thái, lưu nháp, quản trị) ghi vào đây.
const users: AdminUserDto[] = USERS.map(u => ({
  id: u.id,
  username: u.username,
  full_name: u.full_name,
  email: u.email ?? null,
  department_id: u.department_id ?? null,
  is_active: true,
  created_at: '2026-10-25T08:00:00Z',
  roles: [...u.roles],
}))
const userPasswords = new Map<number, string>(USERS.map(u => [u.id, DEMO_PASSWORD]))
const departments: AdminDepartmentDto[] = DEPARTMENTS.map(d => ({ ...d, is_active: true }))
const devices: AdminDeviceDto[] = DEVICES.map(d => ({ ...d, station_name: d.code, is_active: true }))
const serviceItems: AdminServiceItemDto[] = SERVICE_ITEMS.map(s => ({ ...s, is_active: true }))
const patients = PATIENTS.map(p => ({ ...p }))
const orders = IMAGING_ORDERS.map(o => ({ ...o }))
const studies = STUDIES.map(s => ({ ...s }))
const reports = REPORTS.map(r => ({ ...r }))
const history = STATUS_HISTORY.map(h => ({ ...h }))
const rooms: MockRoom[] = ROOMS.map(r => ({ ...r }))
const beds: MockBed[] = BEDS.map(b => ({ ...b }))
const bedAssignments: BedAssignmentDto[] = BED_ASSIGNMENTS.map(a => ({ ...a }))
const conflicts: IdentityConflictDto[] = IDENTITY_CONFLICTS.map(c => ({ ...c }))
const auditLogs: AuditLogDto[] = AUDIT_LOGS.map(l => ({ ...l }))

let userSeq = Math.max(...users.map(u => u.id), 0) + 1
let departmentSeq = Math.max(...departments.map(d => d.id), 0) + 1
let deviceSeq = Math.max(...devices.map(d => d.id), 0) + 1
let serviceItemSeq = Math.max(...serviceItems.map(s => s.id), 0) + 1
let roomSeq = Math.max(...rooms.map(r => r.id), 0) + 1
let bedSeq = Math.max(...beds.map(b => b.id), 0) + 1
let bedAssignmentSeq = bedAssignments.length + 1
let historySeq = history.length + 1
let reportSeq = reports.length + 1
let patientSeq = patients.length + 1
let orderSeq = orders.length + 1
let studySeq = studies.length + 1
let auditLogSeq = Math.max(...auditLogs.map(l => l.id), 0) + 1
let currentUserId: number | null = null

function mockUserRef(id: number) {
  const u = users.find(x => x.id === id)
  return { id, username: u?.username, full_name: u?.full_name ?? `Người dùng ${id}` }
}

function recordAudit(input: {
  action: AuditActionDto
  entityType: AuditEntityTypeDto
  entityId?: number | null
  patientId?: number | null
  before?: unknown
  after?: unknown
  actorUsername?: string
  actorUserId?: number | null
}) {
  const actor = currentUserId != null ? users.find(u => u.id === currentUserId) : null
  auditLogs.push({
    id: auditLogSeq++,
    actor_user_id: input.actorUserId !== undefined ? input.actorUserId : (actor?.id ?? null),
    actor_username: input.actorUsername ?? actor?.username ?? 'system',
    action: input.action,
    entity_type: input.entityType,
    entity_id: input.entityId ?? null,
    patient_id: input.patientId ?? null,
    before_value: input.before != null ? JSON.stringify(input.before) : null,
    after_value: input.after != null ? JSON.stringify(input.after) : null,
    ip_address: '127.0.0.1',
    occurred_at: new Date().toISOString(),
  })
}

/* ---------------------------------------- Thông tin lâm sàng (khớp ClinicalSnapshotServiceImpl, V15) */

/*
 * Mock giữ snapshot theo từng chỉ định cùng lịch sử phiên bản, đúng hành vi backend: sửa = ghi phiên bản mới
 * (kèm bản gốc là phiên bản 1 khi sửa lần đầu), `base_version` lệch thì 409, CLINICIAN chỉ đụng được chỉ định
 * do mình chỉ định (D34), phần `functional` và khóa lạ trong payload được giữ nguyên.
 */
interface MockClinicalSnapshot {
  order_id: number
  source: 'SEED' | 'HIS' | 'MANUAL'
  fetched_at: string
  version_no: number
  updated_at: string | null
  updated_by: string | null
  payload: Record<string, unknown>
  versions: ClinicalSnapshotVersionDto[]
}

const clinicalSnapshots = new Map<number, MockClinicalSnapshot>()

const cloneJson = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

function initClinicalSnapshots() {
  clinicalSnapshots.clear()
  for (const [id, payload] of Object.entries(CLINICAL_SNAPSHOTS)) {
    const orderId = Number(id)
    const fetchedAt = '2026-10-31T03:00:00Z'
    const body = cloneJson(payload) as unknown as Record<string, unknown>
    clinicalSnapshots.set(orderId, {
      order_id: orderId,
      source: 'SEED',
      fetched_at: fetchedAt,
      version_no: 1,
      updated_at: null,
      updated_by: null,
      payload: body,
      versions: [{
        order_id: orderId, version_no: 1, source: 'SEED', edited_at: fetchedAt, edited_by: null,
        change_note: 'Bản gốc', current: true, payload: cloneJson(body),
      }],
    })
  }
}
initClinicalSnapshots()

const clinicalSnapshotDto = (s: MockClinicalSnapshot): ClinicalSnapshotDto => ({
  order_id: s.order_id,
  source: s.source,
  fetched_at: s.fetched_at,
  payload: cloneJson(s.payload),
  version_no: s.version_no,
  updated_at: s.updated_at,
  updated_by: s.updated_by,
})

const CLINICAL_LAB_MAX = 100
const clinicalValidation = (message: string) => new ApiError(400, 'VALIDATION_ERROR', message)

/** Cùng các ràng buộc `ClinicalSnapshotUpdateRequest` của backend (400 VALIDATION_ERROR). */
function validateClinicalUpdate(body: Record<string, unknown>): ClinicalSnapshotUpdateDto {
  const baseVersion = body.base_version
  if (typeof baseVersion !== 'number' || !Number.isInteger(baseVersion) || baseVersion < 0) {
    throw clinicalValidation('base_version phải là số nguyên không âm.')
  }
  const overview = body.overview
  if (!overview || typeof overview !== 'object' || Array.isArray(overview)) throw clinicalValidation('overview là bắt buộc.')
  const overviewEntries = Object.entries(overview as Record<string, unknown>)
  if (overviewEntries.length > 40) throw clinicalValidation('overview tối đa 40 mục.')
  for (const [k, v] of overviewEntries) {
    if (!k.trim() || k.length > 100) throw clinicalValidation('Tên mục của overview không hợp lệ.')
    if (typeof v !== 'string' || v.length > 2000) throw clinicalValidation('Nội dung mục của overview không hợp lệ.')
  }
  const list = (name: string, max: number): Record<string, unknown>[] => {
    const v = body[name]
    if (!Array.isArray(v)) throw clinicalValidation(`${name} là bắt buộc.`)
    if (v.length > max) throw clinicalValidation(`${name} tối đa ${max} dòng.`)
    return v as Record<string, unknown>[]
  }
  const blankStr = (v: unknown, max: number) => typeof v !== 'string' || !v.trim() || v.length > max
  const labs = list('labs', CLINICAL_LAB_MAX)
  for (const l of labs) {
    if (blankStr(l.ten, 300) || blankStr(l.trang_thai, 30)) throw clinicalValidation('Dòng xét nghiệm không hợp lệ.')
  }
  const drugs = list('drugs', 100)
  for (const d of drugs) {
    const qty = d.so_luong
    if (blankStr(d.ten, 200) || blankStr(d.don_vi, 30)
      || typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > 10000) {
      throw clinicalValidation('Dòng đơn thuốc không hợp lệ.')
    }
  }
  const surgery = list('surgery', 50)
  for (const r of surgery) {
    const ngay = r.ngay
    if (blankStr(r.ten, 300)
      || (ngay != null && (typeof ngay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ngay)))
      || (r.ghi_chu != null && (typeof r.ghi_chu !== 'string' || r.ghi_chu.length > 1000))) {
      throw clinicalValidation('Dòng phẫu thuật/thủ thuật không hợp lệ.')
    }
  }
  const note = body.change_note
  if (note != null && (typeof note !== 'string' || note.length > 500)) throw clinicalValidation('change_note tối đa 500 ký tự.')
  return body as unknown as ClinicalSnapshotUpdateDto
}

function findClinicalOrder(orderId: number) {
  const order = orders.find(o => o.id === orderId)
  if (!order) throw new ApiError(404, 'IMAGING_ORDER_NOT_FOUND', `Không tìm thấy chỉ định id=${orderId}.`)
  return order
}

/** D34: CLINICIAN chỉ đụng được chỉ định do chính mình chỉ định. */
function enforceMockClinicianScope(order: { id: number; ordering_doctor_name: string }) {
  if (!hasRole('CLINICIAN')) return
  const me = users.find(u => u.id === currentUserId)
  if (!me || me.full_name !== order.ordering_doctor_name) {
    throw new ApiError(403, 'FORBIDDEN', `Chỉ định id=${order.id} không thuộc phạm vi của CLINICIAN đang đăng nhập.`)
  }
}

function loadClinicalSnapshotForRead(orderId: number): MockClinicalSnapshot {
  const order = findClinicalOrder(orderId)
  enforceMockClinicianScope(order)
  const snap = clinicalSnapshots.get(orderId)
  if (!snap) throw new ApiError(404, 'CLINICAL_SNAPSHOT_NOT_FOUND', `Chỉ định id=${orderId} chưa có dữ liệu lâm sàng.`)
  return snap
}

function updateClinicalSnapshot(orderId: number, raw: Record<string, unknown>): ClinicalSnapshotDto {
  // Thứ tự kiểm đúng backend: vai trò (@PreAuthorize) → dữ liệu vào → chỉ định → phạm vi → phiên bản.
  requireRole(hasRole('CLINICIAN'), 'Chỉ bác sĩ lâm sàng được sửa thông tin lâm sàng.')
  const body = validateClinicalUpdate(raw)
  const order = findClinicalOrder(orderId)
  enforceMockClinicianScope(order)

  const actor = users.find(u => u.id === currentUserId)?.username ?? 'system'
  const now = new Date().toISOString()
  const note = body.change_note?.trim() || null
  const existing = clinicalSnapshots.get(orderId)
  if (!existing && body.base_version !== 0) {
    throw new ApiError(409, 'CLINICAL_SNAPSHOT_VERSION_CONFLICT',
      `Chỉ định id=${orderId} chưa có dữ liệu lâm sàng; base_version phải là 0.`)
  }
  if (existing && body.base_version !== existing.version_no) {
    throw new ApiError(409, 'CLINICAL_SNAPSHOT_VERSION_CONFLICT',
      `Dữ liệu lâm sàng đã ở phiên bản ${existing.version_no}, bạn đang sửa phiên bản ${body.base_version}. Hãy tải lại rồi sửa tiếp.`)
  }

  const payload: Record<string, unknown> = existing ? cloneJson(existing.payload) : {}
  const overview: Record<string, string> = {}
  for (const [k, v] of Object.entries(body.overview)) {
    if (k.trim() && v.trim()) overview[k.trim()] = v.trim()
  }
  payload.overview = overview
  payload.labs = body.labs.map((l, i) => ({ stt: i + 1, ten: l.ten.trim(), trang_thai: l.trang_thai.trim() }))
  payload.drugs = body.drugs.map(d => ({ ten: d.ten.trim(), so_luong: d.so_luong, don_vi: d.don_vi.trim() }))
  payload.surgery = body.surgery.map(r => ({
    ten: r.ten.trim(),
    ...(r.ngay ? { ngay: r.ngay } : {}),
    ...(r.ghi_chu?.trim() ? { ghi_chu: r.ghi_chu.trim() } : {}),
  }))
  if (!('functional' in payload)) payload.functional = []

  const snap: MockClinicalSnapshot = existing ?? {
    order_id: orderId, source: 'MANUAL', fetched_at: now, version_no: 0,
    updated_at: null, updated_by: null, payload: {}, versions: [],
  }
  const previousVersion = existing ? existing.version_no : null
  const previousSource = existing ? existing.source : null
  snap.version_no = existing ? existing.version_no + 1 : 1
  snap.source = 'MANUAL'
  snap.updated_at = now
  snap.updated_by = actor
  snap.payload = payload
  snap.versions.push({
    order_id: orderId, version_no: snap.version_no, source: 'MANUAL', edited_at: now, edited_by: actor,
    change_note: note, current: true, payload: cloneJson(payload),
  })
  clinicalSnapshots.set(orderId, snap)

  recordAudit({
    action: 'UPDATE', entityType: 'CLINICAL_SNAPSHOT', entityId: orderId, patientId: order.patient_id,
    before: previousVersion != null ? { version_no: previousVersion, source: previousSource } : undefined,
    after: { version_no: snap.version_no, source: 'MANUAL', ...(note ? { change_note: note } : {}) },
  })
  return clinicalSnapshotDto(snap)
}

const versionSummary = (v: ClinicalSnapshotVersionDto, currentNo: number): ClinicalSnapshotVersionSummaryDto => ({
  version_no: v.version_no, source: v.source, edited_at: v.edited_at, edited_by: v.edited_by,
  change_note: v.change_note, current: v.version_no === currentNo,
})

function listClinicalVersions(orderId: number): ClinicalSnapshotVersionSummaryDto[] {
  const snap = loadClinicalSnapshotForRead(orderId)
  return [...snap.versions]
    .sort((a, b) => b.version_no - a.version_no)
    .map(v => versionSummary(v, snap.version_no))
}

function getClinicalVersion(orderId: number, versionNo: number): ClinicalSnapshotVersionDto {
  const snap = loadClinicalSnapshotForRead(orderId)
  const v = snap.versions.find(x => x.version_no === versionNo)
  if (!v) {
    throw new ApiError(404, 'CLINICAL_SNAPSHOT_VERSION_NOT_FOUND',
      `Chỉ định id=${orderId} không có phiên bản lâm sàng số ${versionNo}.`)
  }
  return { ...versionSummary(v, snap.version_no), order_id: orderId, payload: cloneJson(v.payload) }
}

/* ------------------------------------ Lịch sử khám theo bệnh nhân (IN-27, GET /patients/{id}/timeline) */

/**
 * Khớp hợp đồng `PatientTimeline` trong openapi: mỗi chỉ định của bệnh nhân là một lần khám (mới nhất trước),
 * kèm ca chụp, phiên bản báo cáo mới nhất của từng ca và lâm sàng hiện hành. D34 giống `enforceMockClinicianScope`
 * nhưng **không** ném 403: CLINICIAN xem chỉ định của bác sĩ khác thì `clinical = null`, `clinical_restricted = true`.
 */
function patientTimeline(patientId: number): PatientTimelineDto {
  if (!patients.some(p => p.id === patientId)) {
    throw new ApiError(404, 'PATIENT_NOT_FOUND', `Không tìm thấy bệnh nhân id=${patientId}.`)
  }
  const me = users.find(u => u.id === currentUserId)
  const isClinician = hasRole('CLINICIAN')

  const encounters = orders
    .filter(o => o.patient_id === patientId)
    .sort((a, b) => b.ordered_at.localeCompare(a.ordered_at) || b.id - a.id)
    .map((o): PatientTimelineEncounterDto => {
      const restricted = isClinician && me?.full_name !== o.ordering_doctor_name
      const snap = clinicalSnapshots.get(o.id)
      return {
        order_id: o.id,
        order_code: o.order_code,
        visit_code: o.visit_code ?? null,
        ordered_at: o.ordered_at,
        patient_class: o.patient_class,
        ordering_department_name: departments.find(d => d.id === o.ordering_department_id)?.name ?? '',
        ordering_doctor_name: o.ordering_doctor_name,
        clinical_diagnosis: o.clinical_diagnosis ?? null,
        room: o.room ?? null,
        bed: o.bed ?? null,
        studies: studies
          .filter(s => s.order_id === o.id)
          .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at) || a.id - b.id)
          .map(s => {
            const item = serviceItems.find(x => x.id === s.service_item_id)
            const r = currentReportOf(s.id)
            return {
              study_id: s.id,
              accession_number: s.accession_number,
              modality: item?.modality ?? 'CR',
              service_name: item?.name ?? '',
              status: s.status,
              scheduled_at: s.scheduled_at,
              completed_at: s.completed_at ?? null,
              report: r ? {
                version: r.version,
                status: r.status,
                technique: r.technique ?? null,
                findings: r.findings ?? null,
                diagnosis: r.diagnosis ?? null,
                conclusion: r.conclusion ?? null,
                recommendation: r.recommendation ?? null,
                created_at: r.created_at,
                approved_at: r.approved_at ?? null,
              } : null,
            }
          }),
        clinical: restricted || !snap ? null : {
          version_no: snap.version_no,
          source: snap.source,
          updated_at: snap.updated_at,
          updated_by: snap.updated_by,
          payload: cloneJson(snap.payload),
        },
        clinical_restricted: restricted,
      }
    })

  recordAudit({ action: 'READ', entityType: 'PATIENT', entityId: patientId, patientId })
  return { patient: patientDto(patientId), encounters }
}

const refill = <T extends object>(target: T[], source: readonly T[]) => {
  target.splice(0, target.length, ...source.map(x => ({ ...x })))
}

const MOCK_STORAGE_KEY = 'vr-ris.mock-db.v1'

function canUseMockStorage(): boolean {
  return typeof window !== 'undefined' && import.meta.env.MODE !== 'test' && typeof window.localStorage !== 'undefined'
}

function saveMockState(): void {
  if (!canUseMockStorage()) return
  try {
    window.localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify({
      users,
      userPasswords: Array.from(userPasswords.entries()),
      departments,
      devices,
      serviceItems,
      patients,
      orders,
      studies,
      reports,
      history,
      rooms,
      beds,
      bedAssignments,
      conflicts,
      auditLogs,
    }))
  } catch {
    // Bỏ qua lỗi quota / chế độ riêng tư
  }
}

function hydrateMockState(): void {
  if (!canUseMockStorage()) return
  try {
    const raw = window.localStorage.getItem(MOCK_STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (Array.isArray(parsed.users)) users.splice(0, users.length, ...(parsed.users as AdminUserDto[]))
    if (Array.isArray(parsed.userPasswords)) {
      userPasswords.clear()
      for (const [id, pw] of parsed.userPasswords as [number, string][]) userPasswords.set(id, pw)
    }
    if (Array.isArray(parsed.departments)) departments.splice(0, departments.length, ...(parsed.departments as AdminDepartmentDto[]))
    if (Array.isArray(parsed.devices)) devices.splice(0, devices.length, ...(parsed.devices as AdminDeviceDto[]))
    if (Array.isArray(parsed.serviceItems)) serviceItems.splice(0, serviceItems.length, ...(parsed.serviceItems as AdminServiceItemDto[]))
    if (Array.isArray(parsed.patients)) patients.splice(0, patients.length, ...(parsed.patients as typeof patients))
    if (Array.isArray(parsed.orders)) orders.splice(0, orders.length, ...(parsed.orders as typeof orders))
    if (Array.isArray(parsed.studies)) studies.splice(0, studies.length, ...(parsed.studies as typeof studies))
    if (Array.isArray(parsed.reports)) reports.splice(0, reports.length, ...(parsed.reports as typeof reports))
    if (Array.isArray(parsed.history)) history.splice(0, history.length, ...(parsed.history as typeof history))
    if (Array.isArray(parsed.rooms)) rooms.splice(0, rooms.length, ...(parsed.rooms as MockRoom[]))
    if (Array.isArray(parsed.beds)) beds.splice(0, beds.length, ...(parsed.beds as MockBed[]))
    if (Array.isArray(parsed.bedAssignments)) bedAssignments.splice(0, bedAssignments.length, ...(parsed.bedAssignments as BedAssignmentDto[]))
    if (Array.isArray(parsed.conflicts)) conflicts.splice(0, conflicts.length, ...(parsed.conflicts as IdentityConflictDto[]))
    if (Array.isArray(parsed.auditLogs)) auditLogs.splice(0, auditLogs.length, ...(parsed.auditLogs as AuditLogDto[]))
    userSeq = Math.max(...users.map(u => u.id), 0) + 1
    departmentSeq = Math.max(...departments.map(d => d.id), 0) + 1
    deviceSeq = Math.max(...devices.map(d => d.id), 0) + 1
    serviceItemSeq = Math.max(...serviceItems.map(s => s.id), 0) + 1
    roomSeq = Math.max(...rooms.map(r => r.id), 0) + 1
    bedSeq = Math.max(...beds.map(b => b.id), 0) + 1
    bedAssignmentSeq = Math.max(...bedAssignments.map(a => a.id), 0) + 1
    historySeq = Math.max(...history.map(h => h.id), 0) + 1
    reportSeq = Math.max(...reports.map(r => r.id), 0) + 1
    patientSeq = Math.max(...patients.map(p => p.id), 0) + 1
    orderSeq = Math.max(...orders.map(o => o.id), 0) + 1
    studySeq = Math.max(...studies.map(s => s.id), 0) + 1
    auditLogSeq = Math.max(...auditLogs.map(l => l.id), 0) + 1
  } catch {
    // Dữ liệu lỗi thì giữ seed mặc định
  }
}

hydrateMockState()

/**
 * Đưa mock server về đúng seed ban đầu và đăng xuất. Chỉ dùng trong test: trạng thái mock là
 * biến cấp module (dùng chung mọi `createMockClient()`), test nào sửa dữ liệu phải gọi hàm này
 * trong `beforeEach` để không phụ thuộc thứ tự chạy.
 */
export function resetMockState(): void {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try { window.localStorage.removeItem(MOCK_STORAGE_KEY) } catch { /* ignore */ }
  }
  users.splice(0, users.length, ...USERS.map(u => ({
    id: u.id,
    username: u.username,
    full_name: u.full_name,
    email: u.email ?? null,
    department_id: u.department_id ?? null,
    is_active: true,
    created_at: '2026-10-25T08:00:00Z',
    roles: [...u.roles],
  })))
  userPasswords.clear()
  for (const u of USERS) userPasswords.set(u.id, DEMO_PASSWORD)
  departments.splice(0, departments.length, ...DEPARTMENTS.map(d => ({ ...d, is_active: true })))
  devices.splice(0, devices.length, ...DEVICES.map(d => ({ ...d, station_name: d.code, is_active: true })))
  serviceItems.splice(0, serviceItems.length, ...SERVICE_ITEMS.map(s => ({ ...s, is_active: true })))
  refill(patients, PATIENTS)
  refill(orders, IMAGING_ORDERS)
  refill(studies, STUDIES)
  refill(reports, REPORTS)
  refill(history, STATUS_HISTORY)
  refill(rooms, ROOMS)
  refill(beds, BEDS)
  refill(bedAssignments, BED_ASSIGNMENTS)
  refill(conflicts, IDENTITY_CONFLICTS)
  refill(auditLogs, AUDIT_LOGS)
  initClinicalSnapshots()
  userSeq = Math.max(...users.map(u => u.id), 0) + 1
  departmentSeq = Math.max(...departments.map(d => d.id), 0) + 1
  deviceSeq = Math.max(...devices.map(d => d.id), 0) + 1
  serviceItemSeq = Math.max(...serviceItems.map(s => s.id), 0) + 1
  roomSeq = Math.max(...rooms.map(r => r.id), 0) + 1
  bedSeq = Math.max(...beds.map(b => b.id), 0) + 1
  bedAssignmentSeq = bedAssignments.length + 1
  historySeq = history.length + 1
  reportSeq = reports.length + 1
  patientSeq = patients.length + 1
  orderSeq = orders.length + 1
  studySeq = studies.length + 1
  auditLogSeq = Math.max(...auditLogs.map(l => l.id), 0) + 1
  currentUserId = null
}

/**
 * CHỈ DÙNG TRONG TEST: truy cập thẳng dữ liệu mock để dựng tình huống không tạo được qua API
 * (ví dụ ca APPROVING mất báo cáo do dữ liệu lệch — backend vẫn phải chặn T7). Gọi
 * `resetMockState()` sau đó để trả lại seed.
 */
export const mockDbForTests = { studies, reports, rooms, beds, bedAssignments, conflicts, patients }

/* ------------------------------------------------------------------ Tiện ích */

function ageOf(dob: string | null, precision: string): { age: number | null; approximate: boolean } {
  if (!dob) return { age: null, approximate: precision !== 'DAY' }
  const d = new Date(dob)
  const now = new Date()
  let age = now.getFullYear() - d.getFullYear()
  if (precision === 'DAY' || precision === 'MONTH') {
    const before =
      now.getMonth() < d.getMonth() ||
      (precision === 'DAY' && now.getMonth() === d.getMonth() && now.getDate() < d.getDate())
    if (before) age -= 1
  }
  return { age: age < 0 ? null : age, approximate: precision !== 'DAY' }
}

function patientDto(id: number) {
  const p = patients.find(x => x.id === id)!
  const { age, approximate } = ageOf(p.date_of_birth ?? null, p.dob_precision)
  return { ...p, age, age_approximate: approximate }
}

function currentReportOf(studyId: number): ReportDto | undefined {
  return reports
    .filter(r => r.study_id === studyId)
    .sort((a, b) => b.version - a.version)[0]
}

function rowOf(study: StudyDto): WorklistRowDto {
  const order = orders.find(o => o.id === study.order_id)!
  const report = currentReportOf(study.id)
  return {
    study,
    order,
    patient: patientDto(order.patient_id),
    service_item: serviceItems.find(s => s.id === study.service_item_id)!,
    device: study.device_id == null ? null : devices.find(d => d.id === study.device_id) ?? null,
    department: departments.find(d => d.id === order.ordering_department_id) ?? null,
    report_summary: report
      ? { version: report.version, status: report.status, technique: report.technique, conclusion: report.conclusion }
      : null,
  }
}

/** Khoa cha kéo theo cả nhánh con (openapi: "gồm cả nhánh con"). */
function departmentBranch(ids: number[]): Set<number> {
  const out = new Set<number>(ids)
  let added = true
  while (added) {
    added = false
    for (const d of departments) {
      if (d.parent_id != null && out.has(d.parent_id) && !out.has(d.id)) {
        out.add(d.id)
        added = true
      }
    }
  }
  return out
}

const asArray = (v: QueryValue): string[] =>
  v == null ? [] : Array.isArray(v) ? v.map(String) : [String(v)]

const asNumbers = (v: QueryValue): number[] => asArray(v).map(Number).filter(n => !Number.isNaN(n))

function timeFieldValue(study: StudyDto, order: { ordered_at: string }, field: string): string | null {
  if (field === 'ORDERED') return order.ordered_at
  if (field === 'COMPLETED') return study.completed_at ?? null
  return study.scheduled_at
}

function requireAuth() {
  if (currentUserId == null) {
    // Cùng mã với security.RestAuthenticationEntryPoint của backend.
    throw new ApiError(401, 'UNAUTHORIZED', 'Chưa đăng nhập hoặc token không hợp lệ.')
  }
}

function hasRole(role: RoleCode): boolean {
  return users.find(u => u.id === currentUserId)?.roles.includes(role) ?? false
}

/* --------------------------------------------------------------- Định tuyến */

function matchPath(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/')
  const a = path.split('/')
  if (p.length !== a.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(a[i])
    else if (p[i] !== a[i]) return null
  }
  return params
}

/** Lượt xếp giường còn mở của bệnh nhân (nơi đang nằm), kèm khoa của buồng — null nếu không nằm giường nào. */
function currentLocationOf(patientId: number): { bedCode: string; roomCode: string; departmentId: number | null } | null {
  const open = bedAssignments.find(a => a.patient_id === patientId && a.released_at == null)
  if (!open) return null
  const room = rooms.find(r => r.code === open.room_code)
  return { bedCode: open.bed_code, roomCode: open.room_code, departmentId: room?.department_id ?? null }
}

/**
 * Điều kiện vị trí — khớp `StudyDaoImpl.locationPredicate`: khoa chỉ định / buồng / giường ghi trên phiếu,
 * HOẶC bệnh nhân đang nằm ở giường, buồng hoặc một buồng của khoa đã chọn. Gộp OR.
 */
function matchesLocation(r: WorklistRowDto, wardDeptIds: number[], roomCodes: string[], bedCodes: string[]): boolean {
  if (wardDeptIds.includes(r.order.ordering_department_id)) return true
  if (r.order.room != null && roomCodes.includes(r.order.room)) return true
  if (r.order.bed != null && bedCodes.includes(r.order.bed)) return true
  const now = currentLocationOf(r.patient.id)
  if (!now) return false
  return (now.departmentId != null && wardDeptIds.includes(now.departmentId))
    || roomCodes.includes(now.roomCode)
    || bedCodes.includes(now.bedCode)
}

/**
 * Các dòng worklist khớp bộ lọc — một nhánh code cho `GET /studies`, `GET /studies/status-counts` và
 * `GET /wards`, khớp backend (`WorklistFilterSupport` + `StudyDaoImpl`).
 * `ignoreTabStatus`: bỏ tab/trạng thái (ô đếm theo trạng thái); `ignoreLocation`: bỏ điều kiện vị trí
 * (cây khoa đếm theo từng nút).
 */
function filterWorklistRows(
  query: Record<string, QueryValue>,
  { ignoreTabStatus = false, ignoreLocation = false }: { ignoreTabStatus?: boolean; ignoreLocation?: boolean } = {},
): WorklistRowDto[] {
  // Không truyền `tab` nghĩa là lấy cả hai tab (dùng cho bảng "ca khác của cùng bệnh nhân").
  const tab = ignoreTabStatus ? undefined : (query.tab as string | undefined)
  const timeField = (query.time_field as string) ?? 'SCHEDULED'
  const statuses = ignoreTabStatus ? [] : (asArray(query.status) as StudyStatus[])
  const deptIds = asNumbers(query.department_id)
  const deviceIds = asNumbers(query.device_id)
  const branch = deptIds.length ? departmentBranch(deptIds) : null
  // Điều kiện "vị trí" của cây khoa lâm sàng — khớp backend `StudyDaoImpl.locationPredicate`: khoa chỉ
  // định, buồng, giường ghi trên phiếu gộp bằng OR; giá trị rỗng/toàn khoảng trắng bị bỏ qua.
  const wardDeptIds = ignoreLocation ? [] : asNumbers(query.ordering_department_id)
  const roomCodes = ignoreLocation ? [] : asArray(query.room).map(s => s.trim()).filter(Boolean)
  const bedCodes = ignoreLocation ? [] : asArray(query.bed).map(s => s.trim()).filter(Boolean)
  const hasLocation = wardDeptIds.length > 0 || roomCodes.length > 0 || bedCodes.length > 0

  const dateFrom = query.date_from ? new Date(`${query.date_from}T00:00:00`) : null
  const dateTo = query.date_to ? new Date(`${query.date_to}T23:59:59`) : null

  const text = (v: QueryValue) => (v == null ? '' : String(v).trim().toLowerCase())
  const patientCode = text(query.patient_code)
  const fullName = text(query.full_name)
  const visitCode = text(query.visit_code)
  const orderCode = text(query.order_code)

  let rows = studies.map(rowOf)

  rows = rows.filter(r => {
    const inPending = r.study.status === 'SCHEDULED'
    if (tab === 'PENDING' && !inPending) return false
    if (tab === 'DONE' && inPending) return false

    if (statuses.length && !statuses.includes(r.study.status)) return false
    if (branch && (r.device == null || !branch.has(r.device.department_id)) && !branch.has(r.order.ordering_department_id)) return false
    if (deviceIds.length && (r.study.device_id == null || !deviceIds.includes(r.study.device_id))) return false
    if (hasLocation && !matchesLocation(r, wardDeptIds, roomCodes, bedCodes)) return false
    if (query.modality && r.service_item.modality !== query.modality) return false
    if (query.patient_class && r.order.patient_class !== query.patient_class) return false
    if (patientCode && !r.patient.patient_code.toLowerCase().includes(patientCode)) return false
    if (fullName && !r.patient.full_name.toLowerCase().includes(fullName)) return false
    if (visitCode && !(r.order.visit_code ?? '').toLowerCase().includes(visitCode)) return false
    if (orderCode && !r.order.order_code.toLowerCase().includes(orderCode)) return false

    if (dateFrom || dateTo) {
      const raw = timeFieldValue(r.study, r.order, timeField)
      if (!raw) return false
      const at = new Date(raw)
      if (dateFrom && at < dateFrom) return false
      if (dateTo && at > dateTo) return false
    }
    return true
  })
  return rows
}

/**
 * `GET /wards` — cây khoa lâm sàng, khớp backend `WardServiceImpl` + `rule.WardTreeRule`: khoa gốc loại KHOA
 * không có máy chụp trong nhánh; số ca ở mỗi nút tính trên các ca khớp bộ lọc worklist (bỏ điều kiện vị trí)
 * theo đúng điều kiện của bộ lọc vị trí.
 */
function wardTree(query: Record<string, QueryValue>): WardDto[] {
  const rows = filterWorklistRows(query, { ignoreLocation: true })
  const activeDepts = departments.filter(d => d.is_active !== false)
  const withDevices = new Set(devices.map(d => d.department_id))
  const subtree = (id: number): number[] =>
    [id, ...activeDepts.filter(d => d.parent_id === id).flatMap(d => subtree(d.id))]
  const wards = activeDepts
    .filter(d => d.parent_id == null && d.type === 'KHOA' && !subtree(d.id).some(id => withDevices.has(id)))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id)
  const lying = new Map(rows.map(r => [r.patient.id, currentLocationOf(r.patient.id)] as const))

  return wards.map(ward => {
    const wardRooms = rooms.filter(r => r.department_id === ward.id && r.is_active)
    const roomDtos: WardRoomDto[] = wardRooms.map(room => {
      const roomBeds = beds.filter(b => b.room_id === room.id && b.is_active)
      const bedDtos: WardBedDto[] = roomBeds.map(bed => ({
        id: bed.id,
        code: bed.code,
        bed_no: bed.bed_no,
        is_occupied: bed.is_occupied,
        study_count: rows.filter(r => r.order.bed === bed.code || lying.get(r.patient.id)?.bedCode === bed.code).length,
      }))
      return {
        id: room.id,
        code: room.code,
        floor_no: room.floor_no,
        is_full: room.is_full,
        bed_count: bedDtos.length,
        occupied_bed_count: bedDtos.filter(b => b.is_occupied).length,
        study_count: rows.filter(r => r.order.room === room.code || lying.get(r.patient.id)?.roomCode === room.code).length,
        beds: bedDtos,
      }
    })
    return {
      department_id: ward.id,
      code: ward.code,
      name: ward.name,
      room_count: roomDtos.length,
      bed_count: roomDtos.reduce((n, r) => n + r.bed_count, 0),
      occupied_bed_count: roomDtos.reduce((n, r) => n + r.occupied_bed_count, 0),
      study_count: rows.filter(r => r.order.ordering_department_id === ward.id
        || lying.get(r.patient.id)?.departmentId === ward.id).length,
      rooms: roomDtos,
    }
  })
}

function listStudies(query: Record<string, QueryValue>): PageDto<WorklistRowDto> {
  let rows = filterWorklistRows(query)

  const sort = (query.sort as string) ?? ''
  if (sort) {
    const [field, dir] = sort.split(',')
    const sign = dir === 'desc' ? -1 : 1
    const pick = (r: WorklistRowDto): string => {
      switch (field) {
        case 'patient_code': return r.patient.patient_code
        case 'full_name': return r.patient.full_name
        case 'status': return r.study.status
        case 'order_code': return r.order.order_code
        case 'ordered_at': return r.order.ordered_at
        case 'completed_at': return r.study.completed_at ?? ''
        default: return r.study.scheduled_at
      }
    }
    rows = [...rows].sort((a, b) => pick(a).localeCompare(pick(b), 'vi', { numeric: true }) * sign)
  }

  const page = Number(query.page ?? 1)
  const pageSize = Number(query.page_size ?? 20)
  return {
    page,
    page_size: pageSize,
    total: rows.length,
    items: rows.slice((page - 1) * pageSize, page * pageSize),
  }
}

/* -------------------------------------------- Chuyển trạng thái (khớp backend) */

/*
 * Bám đúng `service/impl/StudyServiceImpl.transition` + `applyT2..applyT10` của backend: cùng
 * HTTP status, cùng mã lỗi, cùng thứ tự kiểm (vai trò → người giữ ca → điều kiện → lý do), để
 * Frontend ở chế độ `mock` gặp đúng những lỗi sẽ gặp ở chế độ `live`.
 */

const forbidden = (message: string) => new ApiError(403, 'FORBIDDEN', message)

function requireRole(allowed: boolean, message: string) {
  if (!allowed) throw forbidden(message)
}

/** Khớp `RestSupport.WRITE_ORDER_ROLES` (backend): tạo/sửa bệnh nhân, chỉ định, ca chụp — ADMIN không làm. */
function requireWriteOrderRole() {
  requireRole(hasRole('CLINICIAN') || hasRole('TECHNICIAN'), 'Chỉ bác sĩ lâm sàng và KTV được tạo/sửa bệnh nhân, chỉ định, ca chụp.')
}

function requireReason(reason: string | null | undefined, message: string) {
  if (!reason?.trim()) throw new ApiError(422, 'TRANSITION_REASON_REQUIRED', message)
}

const userIdOf = (ref: { id?: number | null } | null | undefined): number | null => ref?.id ?? null

function requireReadingHolder(study: StudyDto, callerId: number, message: string) {
  if (userIdOf(study.reading_user) !== callerId) {
    throw new ApiError(403, 'REPORT_NOT_HOLDER', message)
  }
}

function requireApprovingHolder(study: StudyDto, callerId: number, message: string) {
  if (userIdOf(study.approving_user) !== callerId) {
    throw new ApiError(403, 'NOT_APPROVING_HOLDER', message)
  }
}

function requireApproverNotReader(study: StudyDto, report: ReportDto | undefined, callerId: number) {
  if (userIdOf(study.reading_user) === callerId || userIdOf(report?.created_by) === callerId) {
    throw new ApiError(403, 'APPROVER_CANNOT_BE_READER', 'Người duyệt không được là người đọc báo cáo.')
  }
}

function newDraftReport(studyId: number, version: number, authorId: number, template?: ReportDto): ReportDto {
  const report: ReportDto = {
    id: reportSeq++,
    study_id: studyId,
    version,
    status: 'DRAFT',
    origin: template?.origin ?? 'MANUAL',
    technique: template?.technique ?? null,
    findings: template?.findings ?? null,
    diagnosis: template?.diagnosis ?? null,
    conclusion: template?.conclusion ?? null,
    recommendation: template?.recommendation ?? null,
    created_by: mockUserRef(authorId),
    created_at: new Date().toISOString(),
    approved_by: null,
    approved_at: null,
  }
  reports.push(report)
  return report
}

function applyTransition(studyId: number, body: TransitionRequestDto): TransitionResultDto {
  const study = studies.find(s => s.id === studyId)
  if (!study) throw new ApiError(404, 'STUDY_NOT_FOUND', 'Không tìm thấy ca chụp.')

  const callerId = currentUserId!
  const isAdmin = hasRole('ADMIN')
  const isTech = hasRole('TECHNICIAN')
  const isRadiologist = hasRole('RADIOLOGIST')
  const isApprover = hasRole('APPROVER')
  if (!isAdmin && !isTech && !isRadiologist && !isApprover) {
    // Backend chặn ở @PreAuthorize(TRANSITION_ROLES) — CLINICIAN không chuyển trạng thái.
    throw forbidden('Không có quyền chuyển trạng thái ca chụp.')
  }

  const from = study.status
  const to = body.to_status
  const transition = TRANSITIONS.find(t => t.from === from && t.to === to)
  if (!transition) {
    throw new ApiError(409, 'INVALID_TRANSITION', `Không cho phép chuyển trạng thái từ ${from} sang ${to}.`)
  }

  const now = new Date().toISOString()
  let report = currentReportOf(studyId)

  switch (transition.code) {
    case 'T2':
      requireRole(isTech, 'Chỉ KTV được chuyển SCHEDULED → UNREAD.')
      if (!study.study_instance_uid) {
        throw new ApiError(422, 'STUDY_NO_DICOM_IMAGE', 'Chưa có study_instance_uid, không thể chuyển sang UNREAD.')
      }
      study.status = 'UNREAD'
      // openapi Study.completed_at: "Kết thúc chụp, đặt khi chuyển SCHEDULED → UNREAD" (khớp backend).
      study.completed_at ??= now
      break

    case 'T3':
      requireRole(isRadiologist, 'Chỉ BS CĐHA được mở ca để đọc.')
      if (study.reading_user && userIdOf(study.reading_user) !== callerId) {
        throw new ApiError(409, 'STUDY_LOCKED_BY_ANOTHER', 'Ca chụp đang được mở đọc bởi bác sĩ khác.')
      }
      study.status = 'READING'
      study.reading_user = mockUserRef(callerId)
      // started_at/completed_at là thời gian CHỤP — T3 (mở đọc) không đặt started_at (khớp backend).
      // Chỉ tạo DRAFT v1 khi chưa có báo cáo; bản RETURNED/DRAFT có sẵn giữ nguyên trạng thái.
      if (!report) report = newDraftReport(studyId, 1, callerId)
      else if (report.status === 'DRAFT') report.created_by = mockUserRef(callerId)
      break

    case 'T4':
      if (!isAdmin) {
        requireRole(isRadiologist, 'Không có quyền giải phóng khóa hoặc bỏ dở ca chụp.')
        requireReadingHolder(study, callerId, 'Chỉ người đang giữ ca được bỏ dở.')
      }
      requireReason(body.reason, 'T4 (bỏ dở) bắt buộc có lý do.')
      study.status = 'UNREAD'
      study.reading_user = null
      break

    case 'T5':
      requireRole(isRadiologist, 'Chỉ BS CĐHA được chốt đọc ca chụp.')
      requireReadingHolder(study, callerId, 'Chỉ người đang giữ ca được chốt đọc.')
      if (!report || !report.technique?.trim() || !report.conclusion?.trim()) {
        throw new ApiError(422, 'REPORT_INCOMPLETE', 'Kỹ thuật và kết luận không được để trống khi chốt đọc.')
      }
      study.status = 'READ'
      report.status = 'FINAL'
      break

    case 'T6':
      requireRole(isApprover, 'Chỉ BS duyệt được mở ca để duyệt.')
      requireApproverNotReader(study, report, callerId)
      study.status = 'APPROVING'
      study.approving_user = mockUserRef(callerId)
      break

    case 'T7':
      if (isAdmin && !isApprover) {
        throw new ApiError(403, 'ADMIN_CANNOT_APPROVE', 'Admin không được duyệt báo cáo.')
      }
      requireRole(isApprover, 'Chỉ BS duyệt được duyệt ca chụp.')
      requireApprovingHolder(study, callerId, 'Chỉ người đã mở duyệt được duyệt ca chụp này.')
      requireApproverNotReader(study, report, callerId)
      if (!report) {
        throw new ApiError(422, 'REPORT_INCOMPLETE', 'Ca chụp chưa có báo cáo, không thể duyệt.')
      }
      study.status = 'APPROVED'
      // Không ghi đè completed_at (thời gian chụp, đặt ở T2) — khớp backend.
      report.status = 'APPROVED'
      report.approved_by = mockUserRef(callerId)
      report.approved_at = now
      break

    case 'T8':
      requireRole(isApprover, 'Chỉ BS duyệt được trả lại ca chụp để sửa.')
      requireApprovingHolder(study, callerId, 'Chỉ người đang mở duyệt được trả lại ca chụp này.')
      requireReason(body.reason, 'T8 (trả lại) bắt buộc có lý do.')
      study.status = 'READING'
      study.approving_user = null
      if (report) report.status = 'RETURNED'
      break

    case 'T9':
      requireRole(isAdmin || isApprover, 'Chỉ Admin hoặc BS duyệt được mở lại ca đã duyệt.')
      requireReason(body.reason, 'T9 (mở lại ca đã duyệt) bắt buộc có lý do.')
      study.status = 'READING'
      study.approving_user = null
      // Giữ completed_at: đó là thời gian kết thúc chụp, không phải thời điểm duyệt (khớp backend).
      if (report) {
        const authorId = userIdOf(study.reading_user) ?? callerId
        report = newDraftReport(studyId, report.version + 1, authorId, report)
      }
      break

    case 'T10':
      requireRole(isAdmin || isTech, 'Chỉ Admin và KTV được hủy ca chụp.')
      if (study.study_instance_uid) {
        throw new ApiError(
          422, 'CANNOT_CANCEL_STUDY_WITH_IMAGE',
          'Không thể hủy ca chụp đã có ảnh trong PACS (study_instance_uid khác null).')
      }
      requireReason(body.reason, 'T10 (hủy ca chụp) bắt buộc có lý do.')
      study.status = 'CANCELLED'
      break

    default:
      throw new ApiError(409, 'INVALID_TRANSITION', `Không cho phép chuyển trạng thái từ ${from} sang ${to}.`)
  }

  const entry: StatusHistoryEntryDto = {
    id: historySeq++,
    study_id: studyId,
    from_status: from,
    to_status: to,
    transition_code: transition.code,
    changed_by: mockUserRef(callerId),
    changed_at: now,
    reason: body.reason?.trim() || null,
    note: body.note?.trim() || null,
  }
  history.push(entry)

  const order = orders.find(o => o.id === study.order_id)
  recordAudit({
    action: 'STATUS_CHANGE',
    entityType: 'STUDY',
    entityId: study.id,
    patientId: order?.patient_id ?? null,
    before: { status: from },
    after: { status: to, transition: transition.code, reason: entry.reason },
  })

  return { study, history_entry: entry, report: report ?? null }
}

/* --------------------------- Ghi dữ liệu bệnh nhân / chỉ định / ca chụp (Task 7) */

const str = (v: unknown): string | null => {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t === '' ? null : t
}

function requireFields(body: Record<string, unknown>, fields: string[]) {
  const missing = fields.filter(f => str(body[f]) == null && body[f] == null)
  if (missing.length) {
    throw new ApiError(
      400, 'VALIDATION_ERROR', 'Request không hợp lệ.',
      missing.map(f => ({ field: f, issue: 'bắt buộc' })))
  }
}

/**
 * Mã bệnh nhân kế tiếp của ngày — chép đúng `rule.PatientCodeGenerator` của backend:
 * "BN" + YYMMDD + 3 chữ số tăng dần trong ngày. Bỏ qua mã đã có trong seed.
 */
function nextPatientCode(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const prefix = `BN${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
  for (let seq = 1; seq <= 999; seq++) {
    const candidate = `${prefix}${String(seq).padStart(3, '0')}`
    if (!patients.some(p => p.patient_code === candidate)) return candidate
  }
  throw new ApiError(409, 'PATIENT_CODE_SEQUENCE_EXHAUSTED', 'Đã hết số mã bệnh nhân trong ngày.')
}

/**
 * Mã LSVV (lần khám) kế tiếp của ngày: "VV" + YYMMDD + 3 chữ số tăng dần, cùng khuôn với
 * `nextPatientCode` và `rule.PatientCodeGenerator` của backend.
 *
 * Nghiệp vụ tiếp nhận cấp mã này, bác sĩ không gõ tay — gõ tay thì hai người dễ nhập trùng,
 * hoặc nhập lệch khuôn làm tra cứu theo lần khám trượt.
 */
function nextVisitCode(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const prefix = `VV${String(now.getFullYear()).slice(2)}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
  for (let seq = 1; seq <= 999; seq++) {
    const candidate = `${prefix}${String(seq).padStart(3, '0')}`
    if (!orders.some(o => o.visit_code === candidate)) return candidate
  }
  throw new ApiError(409, 'VISIT_CODE_SEQUENCE_EXHAUSTED', 'Đã hết số mã LSVV trong ngày.')
}

/**
 * Mã LSVV dùng cho một chỉ định mới.
 *
 * Thứ tự ưu tiên:
 * 1. mã client gửi lên (luồng HIS, hoặc khi thêm chỉ định vào đúng lần khám đang mở);
 * 2. mã của lần khám gần nhất **trong ngày** của chính bệnh nhân đó — thêm chỉ định mới cho
 *    bệnh nhân đang nằm viện thì phải gom vào cùng một lần khám, không sinh mã mới;
 * 3. cấp mã mới.
 */
function visitCodeForNewOrder(patientId: number, requested: string | null, now = new Date()): string {
  if (requested) return requested
  const today = now.toISOString().slice(0, 10)
  const sameDay = orders
    .filter(o => o.patient_id === patientId && o.visit_code && (o.ordered_at ?? '').slice(0, 10) === today)
    .sort((a, b) => (b.ordered_at ?? '').localeCompare(a.ordered_at ?? ''))
  return sameDay[0]?.visit_code ?? nextVisitCode(now)
}

/**
 * Khớp `PatientDuplicateSupport` của backend: 409 khi đã có bệnh nhân KHÁC cùng số điện thoại, họ tên
 * và ngày sinh. Chỉ trùng số điện thoại thì cho qua (cảnh báo mềm nằm ở UI, qua `GET /patients?phone=`).
 */
function rejectSuspectedDuplicatePhone(
  phone: string | null, fullName: string | null, dateOfBirth: string | null, excludePatientId: number | null,
) {
  if (!normalizePhone(phone) || !fullName || !dateOfBirth) return
  const existing = patients.find(p =>
    p.id !== excludePatientId
    && samePhone(p.phone, phone)
    && isSamePerson(fullName, dateOfBirth, p.full_name, p.date_of_birth))
  if (existing) {
    throw new ApiError(
      409, 'PATIENT_SUSPECTED_DUPLICATE_PHONE',
      `Số điện thoại, họ tên và ngày sinh trùng với bệnh nhân khác (mã ${existing.patient_code}) — nghi trùng người.`)
  }
}

function createPatient(body: Record<string, unknown>) {
  requireWriteOrderRole()
  requireFields(body, ['full_name', 'dob_precision', 'gender'])
  // `patient_code` là TÙY CHỌN: không gửi thì mock cấp mã theo thứ tự trong ngày, giống backend.
  const code = str(body.patient_code) ?? nextPatientCode()

  // Cùng mã lỗi backend trả (service/impl/PatientServiceImpl) để Frontend xử lý giống nhau
  // ở cả hai chế độ.
  if (patients.some(p => p.patient_code.toLowerCase() === code.toLowerCase())) {
    throw new ApiError(409, 'PATIENT_DUPLICATE_CODE', `Mã bệnh nhân "${code}" đã tồn tại.`)
  }
  const bhxh = str(body.social_insurance_no)
  if (bhxh && patients.some(p => p.social_insurance_no === bhxh)) {
    throw new ApiError(
      409, 'PATIENT_SUSPECTED_DUPLICATE',
      `Mã BHXH "${bhxh}" đã gắn với một bệnh nhân khác — cần đối chiếu trước khi tạo.`)
  }
  rejectSuspectedDuplicatePhone(str(body.phone), str(body.full_name), str(body.date_of_birth), null)

  const created = {
    id: patientSeq++,
    patient_code: code,
    his_patient_id: null,
    full_name: str(body.full_name)!,
    date_of_birth: str(body.date_of_birth),
    dob_precision: (str(body.dob_precision) ?? 'DAY') as 'DAY' | 'MONTH' | 'YEAR',
    gender: (str(body.gender) ?? 'U') as 'M' | 'F' | 'O' | 'U',
    social_insurance_no: bhxh,
    phone: str(body.phone),
    address: str(body.address),
    health_check_code: null,
  }
  patients.push(created)
  recordAudit({
    action: 'CREATE',
    entityType: 'PATIENT',
    entityId: created.id,
    patientId: created.id,
    after: { patient_code: created.patient_code, full_name: created.full_name },
  })
  return patientDto(created.id)
}

function updatePatient(patientId: number, body: Record<string, unknown>) {
  requireWriteOrderRole()
  const patient = patients.find(p => p.id === patientId)
  if (!patient) throw new ApiError(404, 'PATIENT_NOT_FOUND', 'Không tìm thấy bệnh nhân.')

  // Khớp PatientServiceImpl.update: ngoài TECHNICIAN, gửi BẤT KỲ trường định danh nào
  // (khác null) là bị từ chối — kể cả khi giá trị không đổi. Frontend vì vậy chỉ gửi trường đã đổi.
  const identityFields = ['full_name', 'date_of_birth', 'dob_precision', 'gender', 'social_insurance_no']
  if (!hasRole('TECHNICIAN') && identityFields.some(f => body[f] != null)) {
    throw new ApiError(403, 'FORBIDDEN', 'CLINICIAN không được sửa các trường định danh bệnh nhân (D24).')
  }
  const bhxh = str(body.social_insurance_no)
  if (bhxh && patients.some(p => p.id !== patientId && p.social_insurance_no === bhxh)) {
    throw new ApiError(
      409, 'PATIENT_SUSPECTED_DUPLICATE',
      `Mã BHXH "${bhxh}" đã gắn với một bệnh nhân khác — cần đối chiếu.`)
  }
  // Chỉ kiểm khi thật sự đổi một trong ba trường — sửa địa chỉ của hồ sơ đã lỡ trùng từ trước không bị chặn.
  const newPhone = str(body.phone)
  const newName = str(body.full_name)
  const newDob = str(body.date_of_birth)
  if ((newPhone != null && newPhone !== patient.phone)
    || (newName != null && newName !== patient.full_name)
    || (newDob != null && newDob !== patient.date_of_birth)) {
    rejectSuspectedDuplicatePhone(
      newPhone ?? patient.phone ?? null, newName ?? patient.full_name, newDob ?? patient.date_of_birth ?? null, patientId)
  }

  const before = {
    full_name: patient.full_name,
    date_of_birth: patient.date_of_birth,
    gender: patient.gender,
    social_insurance_no: patient.social_insurance_no,
    phone: patient.phone,
    address: patient.address,
  }

  // PATCH là cập nhật từng phần: chỉ ghi đè trường thực sự được gửi lên.
  if ('full_name' in body && str(body.full_name)) patient.full_name = str(body.full_name)!
  if ('date_of_birth' in body) patient.date_of_birth = str(body.date_of_birth)
  if ('dob_precision' in body && str(body.dob_precision)) {
    patient.dob_precision = str(body.dob_precision) as 'DAY' | 'MONTH' | 'YEAR'
  }
  if ('gender' in body && str(body.gender)) patient.gender = str(body.gender) as 'M' | 'F' | 'O' | 'U'
  if ('social_insurance_no' in body) patient.social_insurance_no = str(body.social_insurance_no)
  if ('phone' in body) patient.phone = str(body.phone)
  if ('address' in body) patient.address = str(body.address)

  recordAudit({
    action: 'UPDATE',
    entityType: 'PATIENT',
    entityId: patient.id,
    patientId: patient.id,
    before,
    after: {
      full_name: patient.full_name,
      date_of_birth: patient.date_of_birth,
      gender: patient.gender,
      social_insurance_no: patient.social_insurance_no,
      phone: patient.phone,
      address: patient.address,
    },
  })
  return patientDto(patient.id)
}

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

function nextOrderCode(now: Date) {
  const prefix = `PH${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`
  const seq = orders.filter(o => o.order_code.startsWith(prefix)).length + 1
  return `${prefix}${String(seq).padStart(3, '0')}`
}

function nextAccessionNumber(now: Date) {
  const prefix = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`
  const seq = studies.filter(s => s.accession_number.startsWith(prefix)).length + 1
  return `${prefix}${String(seq).padStart(5, '0')}`
}

function buildStudy(orderId: number, body: Record<string, unknown>): StudyDto {
  const serviceItemId = Number(body.service_item_id)
  if (!serviceItems.some(s => s.id === serviceItemId)) {
    throw new ApiError(422, 'STUDY_SERVICE_ITEM_NOT_FOUND', 'Dịch vụ chụp không tồn tại.')
  }
  const deviceId = body.device_id == null ? null : Number(body.device_id)
  if (deviceId != null && !devices.some(d => d.id === deviceId)) {
    throw new ApiError(422, 'STUDY_DEVICE_NOT_FOUND', 'Máy chụp không tồn tại.')
  }
  const now = new Date()
  const study: StudyDto = {
    id: studySeq++,
    accession_number: nextAccessionNumber(now),
    order_id: orderId,
    service_item_id: serviceItemId,
    device_id: deviceId,
    status: 'SCHEDULED',
    study_instance_uid: null,
    scheduled_at: str(body.scheduled_at) ?? now.toISOString(),
    started_at: null,
    completed_at: null,
    due_at: null,
    performed_by: null,
    reading_user: null,
    approving_user: null,
  }
  studies.push(study)
  history.push({
    id: historySeq++,
    study_id: study.id,
    from_status: null,
    to_status: 'SCHEDULED',
    changed_by: mockUserRef(currentUserId!),
    changed_at: now.toISOString(),
    reason: null,
    note: null,
  })
  return study
}

/* ------------------------------------------------- Buồng / giường (bản mock) */

/**
 * Bản mock của `BedAssignmentServiceImpl` + `RoomServiceImpl`: cùng mã lỗi, cùng thứ tự kiểm
 * (vai trò 403 → định dạng/nghiệp vụ 422 → tranh chấp 409). Không có khóa vì mock chạy một luồng.
 */

function requireBedPermission() {
  if (!hasRole('ADMIN') && !hasRole('CLINICIAN')) {
    throw new ApiError(403, 'FORBIDDEN', 'Chỉ ADMIN hoặc CLINICIAN được chọn/chuyển giường.')
  }
}

// API không trả `is_active` (chỉ dùng để lọc), nên dựng DTO từng trường thay vì trả nguyên hàng mock.
const toRoomDto = (r: MockRoom): RoomDto => ({
  id: r.id, code: r.code, floor_no: r.floor_no, department_id: r.department_id, is_full: r.is_full,
})
const toBedDto = (b: MockBed): BedDto => ({
  id: b.id, room_id: b.room_id, code: b.code, bed_no: b.bed_no, is_occupied: b.is_occupied,
})

function listRooms(query: Record<string, QueryValue>) {
  const departmentId = query.department_id != null ? Number(query.department_id) : null
  const availableOnly = query.available_only === true || query.available_only === 'true'
  return rooms
    .filter(r => r.is_active
      && (departmentId == null || r.department_id === departmentId)
      && (!availableOnly || !r.is_full))
    .sort((a, b) => a.floor_no - b.floor_no || a.code.localeCompare(b.code))
    .map(toRoomDto)
}

function listBeds(roomId: number, query: Record<string, QueryValue>) {
  const room = rooms.find(r => r.id === roomId && r.is_active)
  if (!room) throw new ApiError(404, 'ROOM_NOT_FOUND', `Không tìm thấy buồng id=${roomId}`)
  const availableOnly = query.available_only === true || query.available_only === 'true'
  return beds
    .filter(b => b.room_id === roomId && b.is_active && (!availableOnly || !b.is_occupied))
    .sort((a, b) => a.bed_no - b.bed_no)
    .map(toBedDto)
}

/** Cờ lưu nhanh `room.is_full`: tính lại từ số giường thật, giống `rule.RoomOccupancyRule`. */
function recomputeRoomFull(roomId: number) {
  const room = rooms.find(r => r.id === roomId)!
  const active = beds.filter(b => b.room_id === roomId && b.is_active)
  room.is_full = active.length > 0 && active.every(b => b.is_occupied)
}

const openAssignmentOfBed = (bedId: number) =>
  bedAssignments.find(a => a.bed_id === bedId && a.released_at == null)
const openAssignmentOfPatient = (patientId: number) =>
  bedAssignments.find(a => a.patient_id === patientId && a.released_at == null)

function unprocessable(code: string, message: string): never {
  throw new ApiError(422, code, message)
}

/** Xếp / chuyển giường (`BedAssignmentServiceImpl.placeInBed`). */
function placeInBed(patientId: number, visitCode: string | null, bed: MockBed): BedAssignmentDto {
  const room = rooms.find(r => r.id === bed.room_id)!
  if (!room.is_active || !bed.is_active) unprocessable('BED_INACTIVE', `Giường ${bed.code} đã ngừng sử dụng.`)

  const mine = openAssignmentOfPatient(patientId)
  if (mine && mine.bed_id === bed.id) return mine
  if (openAssignmentOfBed(bed.id)) {
    throw new ApiError(409, 'BED_OCCUPIED', `Giường ${bed.code} đang có bệnh nhân khác.`)
  }

  const touchedRooms = new Set<number>([room.id])
  if (mine) {
    mine.released_at = new Date().toISOString()
    const from = beds.find(b => b.id === mine.bed_id)!
    from.is_occupied = false
    touchedRooms.add(from.room_id)
  }
  const created: BedAssignmentDto = {
    id: bedAssignmentSeq++,
    bed_id: bed.id,
    bed_code: bed.code,
    room_code: room.code,
    patient_id: patientId,
    visit_code: visitCode,
    assigned_at: new Date().toISOString(),
    released_at: null,
  }
  bedAssignments.push(created)
  bed.is_occupied = true
  touchedRooms.forEach(recomputeRoomFull)
  return created
}

/** `POST /beds/{id}/assignments`. */
function assignBed(bedId: number, body: Record<string, unknown>): BedAssignmentDto {
  requireFields(body, ['patient_id'])
  const bed = beds.find(b => b.id === bedId)
  if (!bed) throw new ApiError(404, 'BED_NOT_FOUND', `Không tìm thấy giường id=${bedId}`)
  const patientId = Number(body.patient_id)
  if (!patients.some(p => p.id === patientId)) {
    unprocessable('BED_ASSIGNMENT_PATIENT_NOT_FOUND', `Không tìm thấy bệnh nhân id=${patientId}`)
  }
  return placeInBed(patientId, str(body.visit_code), bed)
}

/** `POST /beds/{id}/release`. */
function releaseBed(bedId: number): BedAssignmentDto {
  const bed = beds.find(b => b.id === bedId)
  if (!bed) throw new ApiError(404, 'BED_NOT_FOUND', `Không tìm thấy giường id=${bedId}`)
  const open = openAssignmentOfBed(bedId)
  if (!open) throw new ApiError(409, 'BED_NOT_OCCUPIED', `Giường ${bed.code} hiện không có bệnh nhân.`)
  open.released_at = new Date().toISOString()
  bed.is_occupied = false
  recomputeRoomFull(bed.room_id)
  recordAudit({
    action: 'UPDATE',
    entityType: 'BED_ASSIGNMENT',
    entityId: open.id,
    patientId: open.patient_id,
    before: { bed_code: bed.code, occupied: true },
    after: { bed_code: bed.code, occupied: false, released_at: open.released_at },
  })
  return open
}

/**
 * Trả giường khi chỉ định chuyển sang ngoại trú, chỉ nếu bệnh nhân đang nằm đúng giường ghi trên chỉ định
 * (giường đó có thể thuộc chỉ định khác). Không đòi quyền `bed.assign` (`BedAssignmentServiceImpl.releaseIfPatientAt`).
 */
function releaseIfPatientAt(patientId: number, bedCode: string | null) {
  const open = openAssignmentOfPatient(patientId)
  const bed = open && beds.find(b => b.id === open.bed_id)
  if (!open || !bed || bed.code !== bedCode) return
  open.released_at = new Date().toISOString()
  bed.is_occupied = false
  recomputeRoomFull(bed.room_id)
}

/** Kiểm tra cặp (buồng, giường) của chỉ định rồi xếp bệnh nhân (`placePatientForOrder`). */
function placePatientForOrder(
  patientId: number, visitCode: string | null, departmentId: number,
  patientClass: 'INPATIENT' | 'OUTPATIENT', roomCode: string | null, bedCode: string | null,
) {
  requireBedPermission()
  if (patientClass !== 'INPATIENT') {
    unprocessable('ORDER_LOCATION_ONLY_INPATIENT', 'Chỉ bệnh nhân nội trú mới được chọn buồng/giường.')
  }
  if (roomCode == null || bedCode == null) {
    unprocessable('ORDER_LOCATION_INCOMPLETE', 'Phải chọn đủ cả buồng và giường (hoặc bỏ trống cả hai).')
  }
  if (!isValidRoomCode(roomCode)) {
    unprocessable('ROOM_CODE_INVALID', `Mã buồng '${roomCode}' sai quy tắc (tầng + số phòng 2 chữ số, ví dụ 103).`)
  }
  if (!isValidBedCode(bedCode)) {
    unprocessable('BED_CODE_INVALID', `Mã giường '${bedCode}' sai quy tắc (mã buồng.số giường, ví dụ 103.2).`)
  }
  if (!bedBelongsToRoom(bedCode, roomCode)) {
    unprocessable('BED_NOT_IN_ROOM', `Giường ${bedCode} không thuộc buồng ${roomCode}.`)
  }
  const room = rooms.find(r => r.code === roomCode && r.is_active)
  if (!room) unprocessable('ROOM_NOT_FOUND', `Không có buồng '${roomCode}' trong danh mục.`)
  if (room.department_id !== departmentId) {
    unprocessable('ROOM_NOT_IN_DEPARTMENT', `Buồng ${roomCode} không thuộc khoa chỉ định.`)
  }
  const bed = beds.find(b => b.code === bedCode)
  if (!bed) unprocessable('BED_NOT_FOUND', `Không có giường '${bedCode}' trong danh mục.`)
  if (bed.room_id !== room.id) unprocessable('BED_NOT_IN_ROOM', `Giường ${bedCode} không thuộc buồng ${roomCode}.`)
  placeInBed(patientId, visitCode, bed)
}

function createImagingOrder(body: Record<string, unknown>) {
  requireWriteOrderRole()
  requireFields(body, ['patient_id', 'ordering_department_id', 'ordering_doctor_name', 'patient_class'])
  const patientId = Number(body.patient_id)
  if (!patients.some(p => p.id === patientId)) {
    throw new ApiError(422, 'IMAGING_ORDER_PATIENT_NOT_FOUND', 'Bệnh nhân không tồn tại.')
  }
  const departmentId = Number(body.ordering_department_id)
  if (!departments.some(d => d.id === departmentId)) {
    throw new ApiError(422, 'IMAGING_ORDER_DEPARTMENT_NOT_FOUND', 'Khoa chỉ định không tồn tại.')
  }
  const studyBodies = Array.isArray(body.studies) ? (body.studies as Record<string, unknown>[]) : []
  if (studyBodies.length === 0) {
    throw new ApiError(
      400, 'VALIDATION_ERROR', 'Chỉ định phải có ít nhất một ca chụp.',
      [{ field: 'studies', issue: 'không được rỗng' }])
  }

  // Buồng/giường: cùng luật với `BedAssignmentServiceImpl.placePatientForOrder` (doc/17 mục 3-4).
  const room = str(body.room)
  const bed = str(body.bed)
  const patientClass = (str(body.patient_class) ?? 'OUTPATIENT') as 'INPATIENT' | 'OUTPATIENT'
  const now = new Date()
  // `visit_code` là TÙY CHỌN: không gửi thì mock dùng lại mã lần khám trong ngày của bệnh nhân,
  // hoặc cấp mã mới. Bác sĩ không nhập ô này nữa.
  const visitCode = visitCodeForNewOrder(patientId, str(body.visit_code), now)

  if (room != null || bed != null) {
    placePatientForOrder(patientId, visitCode, departmentId, patientClass, room, bed)
  }

  const order = {
    id: orderSeq++,
    order_code: nextOrderCode(now),
    patient_id: patientId,
    visit_code: visitCode,
    source: 'MANUAL' as const,
    his_order_id: null,
    sync_status: 'NOT_SYNCED' as const,
    ordering_department_id: departmentId,
    ordering_doctor_name: str(body.ordering_doctor_name)!,
    patient_class: patientClass,
    room,
    bed,
    clinical_diagnosis: str(body.clinical_diagnosis),
    ordered_at: str(body.ordered_at) ?? now.toISOString(),
  }
  orders.push(order)
  for (const sb of studyBodies) buildStudy(order.id, sb)
  return order
}

function updateImagingOrder(orderId: number, body: Record<string, unknown>) {
  requireWriteOrderRole()
  const order = orders.find(o => o.id === orderId)
  if (!order) throw new ApiError(404, 'IMAGING_ORDER_NOT_FOUND', 'Không tìm thấy chỉ định.')

  // Khớp `ImagingOrderServiceImpl.update`: PATCH bỏ qua trường null nên KHÔNG xóa được buồng/giường
  // qua đây (trả giường dùng POST /beds/{id}/release). Gửi giường mới = chuyển giường; chỉ gửi
  // giường (không gửi buồng) = đổi giường trong buồng hiện tại. Chuyển sang NGOẠI TRÚ thì giường được
  // trả và buồng/giường trên chỉ định bị xóa (doc/17 mục 4.1).
  const newRoom = str(body.room)
  const newBed = str(body.bed)
  if (newRoom != null || newBed != null) {
    placePatientForOrder(
      order.patient_id,
      'visit_code' in body && body.visit_code != null ? str(body.visit_code) : (order.visit_code ?? null),
      body.ordering_department_id != null ? Number(body.ordering_department_id) : order.ordering_department_id,
      (str(body.patient_class) ?? order.patient_class) as 'INPATIENT' | 'OUTPATIENT',
      newRoom ?? order.room ?? null, newBed)
  }

  const toOutpatient = str(body.patient_class) === 'OUTPATIENT' && (order.room != null || order.bed != null)
  if (toOutpatient) releaseIfPatientAt(order.patient_id, order.bed ?? null)

  if ('visit_code' in body) order.visit_code = str(body.visit_code)
  if ('ordering_doctor_name' in body && str(body.ordering_doctor_name)) {
    order.ordering_doctor_name = str(body.ordering_doctor_name)!
  }
  if ('ordering_department_id' in body && body.ordering_department_id != null) {
    const departmentId = Number(body.ordering_department_id)
    if (!departments.some(d => d.id === departmentId)) {
      throw new ApiError(422, 'IMAGING_ORDER_DEPARTMENT_NOT_FOUND', 'Khoa chỉ định không tồn tại.')
    }
    order.ordering_department_id = departmentId
  }
  if ('patient_class' in body && str(body.patient_class)) {
    order.patient_class = str(body.patient_class) as 'INPATIENT' | 'OUTPATIENT'
  }
  if (newRoom != null) order.room = newRoom
  if (newBed != null) order.bed = newBed
  if (toOutpatient) {
    order.room = null
    order.bed = null
  }
  if ('clinical_diagnosis' in body) order.clinical_diagnosis = str(body.clinical_diagnosis)
  return order
}

function addStudyToOrder(orderId: number, body: Record<string, unknown>) {
  requireWriteOrderRole()
  const order = orders.find(o => o.id === orderId)
  if (!order) throw new ApiError(404, 'IMAGING_ORDER_NOT_FOUND', 'Không tìm thấy chỉ định.')
  requireFields(body, ['service_item_id'])
  return buildStudy(orderId, body)
}

/** `PATCH /studies/{id}` theo openapi `StudyUpdate`; `status` không đổi được ở đây. */
function updateStudy(studyId: number, body: Record<string, unknown>) {
  requireWriteOrderRole()
  const study = studies.find(s => s.id === studyId)
  if (!study) throw new ApiError(404, 'STUDY_NOT_FOUND', 'Không tìm thấy ca chụp.')

  // Khớp StudyServiceImpl.update: chỉ TECHNICIAN được đặt study_instance_uid.
  if (body.study_instance_uid != null && !hasRole('TECHNICIAN')) {
    throw new ApiError(403, 'FORBIDDEN', 'Chỉ KTV được đặt study_instance_uid.')
  }

  if ('service_item_id' in body && body.service_item_id != null) {
    const id = Number(body.service_item_id)
    if (!serviceItems.some(s => s.id === id)) {
      throw new ApiError(422, 'STUDY_SERVICE_ITEM_NOT_FOUND', 'Dịch vụ chụp không tồn tại.')
    }
    study.service_item_id = id
  }
  if ('device_id' in body) {
    const id = body.device_id == null || body.device_id === '' ? null : Number(body.device_id)
    if (id != null && !devices.some(d => d.id === id)) {
      throw new ApiError(422, 'STUDY_DEVICE_NOT_FOUND', 'Máy chụp không tồn tại.')
    }
    study.device_id = id
  }
  if ('scheduled_at' in body && str(body.scheduled_at)) study.scheduled_at = str(body.scheduled_at)!
  if ('study_instance_uid' in body) study.study_instance_uid = str(body.study_instance_uid)
  return study
}

function listImagingOrders(query: Record<string, QueryValue>) {
  const text = (v: QueryValue) => (v == null ? '' : String(v).trim().toLowerCase())
  const orderCode = text(query.order_code)
  const patientCode = text(query.patient_code)

  const matched = orders.filter(o => {
    if (orderCode && !o.order_code.toLowerCase().includes(orderCode)) return false
    if (patientCode) {
      const p = patients.find(x => x.id === o.patient_id)
      if (!p || !p.patient_code.toLowerCase().includes(patientCode)) return false
    }
    return true
  })

  const page = Number(query.page ?? 1)
  const pageSize = Number(query.page_size ?? 20)
  return {
    page,
    page_size: pageSize,
    total: matched.length,
    items: matched.slice((page - 1) * pageSize, page * pageSize),
  }
}

function listPatients(query: Record<string, QueryValue>) {
  const text = (v: QueryValue) => (v == null ? '' : String(v).trim().toLowerCase())
  const q = text(query.q)
  const code = text(query.patient_code)
  const name = text(query.full_name)
  const bhxh = text(query.social_insurance_no)
  const phoneRaw = text(query.phone)
  const phone = normalizePhone(phoneRaw)

  const matched = patients
    .filter(p => {
      // `phone` khớp NGUYÊN số sau khi chuẩn hóa (như backend); gửi số không hợp lệ thì không khớp hồ sơ nào.
      if (phoneRaw && (!phone || !samePhone(p.phone, phone))) return false
      // `q` tim CHUNG: khop ma HOAC ho ten HOAC BHXH — giong `PatientDaoImpl` cua backend
      // (cb.or tren patientCode / fullName / socialInsuranceNo).
      if (q) {
        const hit = p.patient_code.toLowerCase().includes(q)
          || p.full_name.toLowerCase().includes(q)
          || (p.social_insurance_no ?? '').toLowerCase().includes(q)
        if (!hit) return false
      }
      if (code && !p.patient_code.toLowerCase().includes(code)) return false
      if (name && !p.full_name.toLowerCase().includes(name)) return false
      if (bhxh && !(p.social_insurance_no ?? '').toLowerCase().includes(bhxh)) return false
      return true
    })
    .map(p => patientDto(p.id))

  const page = Number(query.page ?? 1)
  const pageSize = Number(query.page_size ?? 20)
  return {
    page,
    page_size: pageSize,
    total: matched.length,
    items: matched.slice((page - 1) * pageSize, page * pageSize),
  }
}

/* ------------------------------------------------ Tải ảnh DICOM lên (PACS) */

/**
 * `POST /studies/{id}/images` của mock server.
 *
 * Chép lại những gì backend thật **phải** làm, để luồng giao diện chạy đúng ở chế độ `mock`:
 *   1. chỉ KTV / Admin được đẩy ảnh (cùng luật với `study_instance_uid` trong `PATCH /studies/{id}`,
 *      `doc/06-rbac-matrix.md` mục 5);
 *   2. ca đã hủy thì không nhận ảnh nữa (`doc/03-state-machine.md`);
 *   3. kiểm magic `DICM` của từng file, file không phải DICOM bị từ chối kèm lý do;
 *   4. ghi `study_instance_uid` PACS trả về vào ca chụp.
 *
 * **Không** đổi trạng thái ca: T2 ("Đánh dấu đã có ảnh") vẫn là một bước người dùng bấm, vì
 * AI/máy móc không được tự chuyển trạng thái thay người (`doc/03`, R-03).
 */
async function uploadStudyImages(studyId: number, form: FormData): Promise<StudyImageUploadResultDto> {
  const study = studies.find(s => s.id === studyId)
  if (!study) throw new ApiError(404, 'STUDY_NOT_FOUND', 'Không tìm thấy ca chụp.')

  if (!hasRole('TECHNICIAN')) {
    throw new ApiError(403, 'FORBIDDEN', 'Chỉ KTV được tải ảnh lên PACS.')
  }
  if (study.status === 'CANCELLED') {
    throw new ApiError(409, 'STUDY_CANCELLED', 'Ca chụp đã hủy nên không nhận thêm ảnh.')
  }

  const files = form.getAll('files').filter((f): f is File => f instanceof File)
  if (files.length === 0) {
    throw new ApiError(422, 'NO_FILES', 'Chưa chọn file nào để tải lên.')
  }

  const rejected: { filename: string; reason: string }[] = []
  let accepted = 0
  for (const file of files) {
    if (isArchive(file.name)) {
      // PACS tự giải nén .zip; mock không mở file nén nên tạm tính là một ảnh.
      accepted++
      continue
    }
    const head = await readFileHead(file, MAGIC_BYTES)
    if (!hasDicmMagic(head)) {
      rejected.push({ filename: file.name, reason: 'Không phải file DICOM (thiếu dấu hiệu "DICM")' })
      continue
    }
    accepted++
  }

  if (accepted === 0) {
    throw new ApiError(422, 'NO_VALID_DICOM', 'Không có file DICOM hợp lệ nào trong lần tải này.')
  }

  // UID chính thức: giữ UID cũ nếu ca đã có ảnh (tải thêm chuỗi), còn không thì lấy UID trình duyệt
  // đọc được từ header; không có nữa thì sinh một UID giả dưới nhánh thử nghiệm 1.2.826.0.1.3680043.
  const expected = form.get('expected_study_instance_uid')
  const uid = study.study_instance_uid
    ?? (typeof expected === 'string' && expected.trim() !== '' ? expected.trim() : null)
    ?? `1.2.826.0.1.3680043.10.1338.${studyId}.${Date.now()}`
  study.study_instance_uid = uid

  console.info('[mock] audit_log UPLOAD_IMAGE', {
    study_id: study.id,
    patient_id: orders.find(o => o.id === study.order_id)?.patient_id ?? null,
    study_instance_uid: uid,
    instances_received: accepted,
    rejected: rejected.length,
  })

  return {
    study_id: study.id,
    study_instance_uid: uid,
    instances_received: accepted,
    series_received: accepted === 0 ? 0 : 1,
    rejected,
    study_status: study.status,
  }
}


/* ------------------------------ Lệch dữ liệu HIS ↔ RIS (identity_conflict) */

/*
 * Chép đúng `service/impl/IdentityConflictServiceImpl` của backend: cùng thứ tự kiểm và cùng mã
 * lỗi, để chạy mock rồi đổi sang `live` không lộ ra hành vi khác. Backend vẫn là nơi chốt.
 */

const CONFLICT_ROLES: RoleCode[] = ['ADMIN', 'TECHNICIAN']

function requireConflictPermission() {
  if (!CONFLICT_ROLES.some(hasRole)) {
    throw new ApiError(403, 'FORBIDDEN', 'Chỉ ADMIN hoặc TECHNICIAN được xem/xử lý lệch dữ liệu.')
  }
}

function conflictDto(c: IdentityConflictDto): IdentityConflictDto {
  return { ...c }
}

function listConflicts(query: Record<string, QueryValue>): PageDto<IdentityConflictDto> {
  const text = (v: QueryValue) => (v == null ? '' : String(v).trim())
  const resolution = text(query.resolution)
  const source = text(query.source)
  const fieldName = text(query.field_name)
  const patientId = query.patient_id != null ? Number(query.patient_id) : null
  const from = text(query.detected_from)
  const to = text(query.detected_to)
  const ascending = text(query.sort).endsWith(':asc')

  const matched = conflicts
    .filter(c => {
      if (resolution && c.resolution !== resolution) return false
      if (source && c.source !== source) return false
      if (fieldName && c.field_name !== fieldName) return false
      if (patientId != null && c.patient_id !== patientId) return false
      if (from && c.detected_at < from) return false
      if (to && c.detected_at > to) return false
      return true
    })
    .sort((a, b) => (ascending ? 1 : -1) * a.detected_at.localeCompare(b.detected_at))
    .map(conflictDto)

  const page = Number(query.page ?? 1)
  const pageSize = Number(query.page_size ?? 20)
  return {
    page,
    page_size: pageSize,
    total: matched.length,
    items: matched.slice((page - 1) * pageSize, page * pageSize),
  }
}

/* ------------------------------------------------- Quản trị hệ thống (mock) */

function requireAdmin() {
  if (!hasRole('ADMIN')) {
    throw new ApiError(403, 'FORBIDDEN', 'Chức năng này chỉ dành cho Quản trị hệ thống (ADMIN).')
  }
}

function listAuditLogs(query: Record<string, QueryValue>): PageDto<AuditLogDto> {
  requireAdmin()
  const patientId = query.patient_id != null && query.patient_id !== '' ? Number(query.patient_id) : null
  const actorUserId = query.actor_user_id != null && query.actor_user_id !== '' ? Number(query.actor_user_id) : null
  const entityId = query.entity_id != null && query.entity_id !== '' ? Number(query.entity_id) : null
  const action = str(query.action)?.toUpperCase() ?? null
  const entityType = str(query.entity_type)?.toUpperCase() ?? null
  const from = str(query.occurred_from) ? new Date(str(query.occurred_from)!) : null
  const to = str(query.occurred_to) ? new Date(str(query.occurred_to)!) : null

  let matched = auditLogs.filter(entry => {
    if (patientId != null && entry.patient_id !== patientId) return false
    if (actorUserId != null && entry.actor_user_id !== actorUserId) return false
    if (entityId != null && entry.entity_id !== entityId) return false
    if (action && entry.action !== action) return false
    if (entityType && entry.entity_type !== entityType) return false
    if (from || to) {
      const at = new Date(entry.occurred_at)
      if (from && at < from) return false
      if (to && at > to) return false
    }
    return true
  })

  matched = [...matched].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || b.id - a.id)
  const page = Math.max(1, Number(query.page ?? 1))
  const pageSize = Math.max(1, Math.min(200, Number(query.page_size ?? 20)))
  return {
    page,
    page_size: pageSize,
    total: matched.length,
    items: matched.slice((page - 1) * pageSize, page * pageSize),
  }
}

function findConflict(id: number): IdentityConflictDto {
  const c = conflicts.find(x => x.id === id)
  if (!c) throw new ApiError(404, 'IDENTITY_CONFLICT_NOT_FOUND', `Không tìm thấy lệch dữ liệu id=${id}.`)
  return c
}

/** Các trường backend áp tự động được (`applyFieldValue`). */
const CONFLICT_APPLICABLE_FIELDS = [
  'patient_code', 'full_name', 'social_insurance_no', 'phone', 'address', 'gender', 'date_of_birth',
]

function resolveConflictRecord(id: number, body: Record<string, unknown>): IdentityConflictDto {
  const conflict = findConflict(id)
  const resolution = String(body.resolution ?? '')
  const manualValue = body.manual_value == null ? null : String(body.manual_value)

  if (conflict.resolution !== 'PENDING') {
    throw new ApiError(409, 'IDENTITY_CONFLICT_ALREADY_RESOLVED',
      `Lệch dữ liệu id=${id} không còn ở trạng thái PENDING.`)
  }
  if (!['KEEP_RIS', 'TAKE_HIS', 'MANUAL_EDIT'].includes(resolution)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'resolution phải là KEEP_RIS, TAKE_HIS hoặc MANUAL_EDIT.')
  }
  if (resolution === 'MANUAL_EDIT' && (manualValue == null || manualValue.trim() === '')) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'manual_value là bắt buộc khi resolution = MANUAL_EDIT.')
  }

  if (resolution === 'TAKE_HIS' || resolution === 'MANUAL_EDIT') {
    const newValue = resolution === 'TAKE_HIS' ? conflict.his_value : manualValue
    if (newValue == null || newValue.trim() === '') {
      throw new ApiError(422, 'IDENTITY_CONFLICT_VALUE_INVALID',
        `Lệch dữ liệu id=${id} không có giá trị HIS — dùng KEEP_RIS hoặc MANUAL_EDIT.`)
    }
    applyConflictValue(conflict, newValue.trim())
  }

  conflict.resolution = resolution as IdentityConflictDto['resolution']
  conflict.resolved_by = currentUserId == null ? null : userRef(currentUserId)
  conflict.resolved_at = new Date().toISOString()
  // Backend ghi audit_log cho mọi lần xử lý lệch (AGENTS.md mục 3); màn Audit Log của admin đọc lại.
  recordAudit({
    action: 'UPDATE',
    entityType: 'IDENTITY_CONFLICT',
    entityId: conflict.id,
    patientId: conflict.patient_id ?? null,
    before: { resolution: 'PENDING', field_name: conflict.field_name },
    after: { resolution, field_name: conflict.field_name, note: body.note == null ? null : String(body.note).trim() || null },
  })
  return conflictDto(conflict)
}

function applyConflictValue(conflict: IdentityConflictDto, newValue: string) {
  if (conflict.patient_id == null) {
    throw new ApiError(422, 'IDENTITY_CONFLICT_PATIENT_NOT_LINKED',
      `Lệch dữ liệu id=${conflict.id} chưa gắn với bệnh nhân nào — không thể TAKE_HIS/MANUAL_EDIT.`)
  }
  const patient = patients.find(p => p.id === conflict.patient_id)
  if (!patient) {
    throw new ApiError(422, 'IDENTITY_CONFLICT_PATIENT_NOT_LINKED',
      `Không tìm thấy bệnh nhân id=${conflict.patient_id}.`)
  }
  const field = conflict.field_name
  if (!CONFLICT_APPLICABLE_FIELDS.includes(field)) {
    throw new ApiError(422, 'IDENTITY_CONFLICT_FIELD_UNSUPPORTED',
      `Trường '${field}' chưa được hỗ trợ áp dụng tự động.`)
  }

  if (field === 'patient_code' && patients.some(p => p.id !== patient.id && p.patient_code === newValue)) {
    throw new ApiError(409, 'PATIENT_DUPLICATE_CODE', `Mã bệnh nhân '${newValue}' đã tồn tại.`)
  }
  if (field === 'social_insurance_no'
    && patients.some(p => p.id !== patient.id && p.social_insurance_no === newValue)) {
    throw new ApiError(409, 'PATIENT_SUSPECTED_DUPLICATE',
      'Số BHXH đã gắn với bệnh nhân khác — nghi trùng người.')
  }

  const snapshot = { ...patient }
  switch (field) {
    case 'patient_code': patient.patient_code = newValue; break
    case 'full_name': patient.full_name = newValue; break
    case 'social_insurance_no': patient.social_insurance_no = newValue; break
    case 'phone': patient.phone = newValue; break
    case 'address': patient.address = newValue; break
    case 'gender': {
      const upper = newValue.toUpperCase()
      if (!['M', 'F', 'O', 'U'].includes(upper)) {
        throw new ApiError(422, 'IDENTITY_CONFLICT_VALUE_INVALID',
          `Giá trị giới tính '${newValue}' không hợp lệ (M/F/O/U).`)
      }
      patient.gender = upper as typeof patient.gender
      break
    }
    case 'date_of_birth': applyConflictDob(patient, newValue); break
  }
  // Đổi số điện thoại, họ tên hoặc ngày sinh có thể biến hồ sơ này thành bản sao của hồ sơ khác: kiểm
  // SAU khi áp giá trị, và hoàn lại nếu bị chặn (backend rollback transaction).
  if (field === 'phone' || field === 'full_name' || field === 'date_of_birth') {
    try {
      rejectSuspectedDuplicatePhone(patient.phone ?? null, patient.full_name, patient.date_of_birth ?? null, patient.id)
    } catch (err) {
      Object.assign(patient, snapshot)
      throw err
    }
  }
}

/** Ngày sinh nhận `YYYY`, `YYYY-MM`, `YYYY-MM-DD`; độ chính xác suy từ độ dài (`doc/02-erd` mục 4.1). */
function applyConflictDob(patient: (typeof patients)[number], raw: string) {
  const value = raw.trim()
  let iso: string
  let precision: 'YEAR' | 'MONTH' | 'DAY'
  if (/^\d{4}$/.test(value)) { iso = `${value}-01-01`; precision = 'YEAR' }
  else if (/^\d{4}-\d{2}$/.test(value)) { iso = `${value}-01`; precision = 'MONTH' }
  else if (/^\d{4}-\d{2}-\d{2}$/.test(value)) { iso = value; precision = 'DAY' }
  else {
    throw new ApiError(422, 'IDENTITY_CONFLICT_VALUE_INVALID',
      `Không parse được giá trị ngày sinh '${raw}' (hỗ trợ YYYY, YYYY-MM, YYYY-MM-DD).`)
  }
  const d = new Date(`${iso}T00:00:00Z`)
  // So lại từng phần: `new Date('2026-02-30')` không ném lỗi mà tự nhảy sang tháng 3.
  const [y, mo, da] = iso.split('-').map(Number)
  const valid = !Number.isNaN(d.getTime())
    && d.getUTCFullYear() === y && d.getUTCMonth() + 1 === mo && d.getUTCDate() === da
  if (!valid) {
    throw new ApiError(422, 'IDENTITY_CONFLICT_VALUE_INVALID', `Ngày sinh '${raw}' không tồn tại.`)
  }
  if (d.getTime() > Date.now() || y < 1900) {
    throw new ApiError(422, 'IDENTITY_CONFLICT_VALUE_INVALID',
      `Ngày sinh '${raw}' nằm ngoài khoảng hợp lệ (1900 đến hôm nay).`)
  }
  patient.date_of_birth = iso
  patient.dob_precision = precision
}

function listAdminUsers(query: Record<string, QueryValue>): AdminUserDto[] {
  requireAdmin()
  const q = str(query.q)?.toLowerCase() ?? ''
  const role = str(query.role)?.toUpperCase() ?? ''
  const deptId = query.department_id != null && query.department_id !== '' ? Number(query.department_id) : null
  const isActive = query.is_active === true || query.is_active === 'true'
    ? true
    : query.is_active === false || query.is_active === 'false'
      ? false
      : null

  return users
    .filter(u => {
      if (isActive != null && u.is_active !== isActive) return false
      if (deptId != null && u.department_id !== deptId) return false
      if (role && !u.roles.includes(role as RoleCode)) return false
      if (q) {
        const hit = u.username.toLowerCase().includes(q)
          || u.full_name.toLowerCase().includes(q)
          || (u.email ?? '').toLowerCase().includes(q)
        if (!hit) return false
      }
      return true
    })
    .map(u => ({ ...u, roles: [...u.roles] }))
}

function createAdminUser(body: Record<string, unknown>): AdminUserDto {
  requireAdmin()
  requireFields(body, ['username', 'password', 'full_name'])
  const username = str(body.username)!.toLowerCase()
  const password = String(body.password ?? '')
  if (!/^[a-z0-9._-]{3,100}$/.test(username)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Tên đăng nhập chỉ gồm chữ thường, số, ".", "_" hoặc "-" (từ 3 ký tự).')
  }
  if (password.length < 8) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Mật khẩu phải có ít nhất 8 ký tự.')
  }
  if (users.some(u => u.username.toLowerCase() === username)) {
    throw new ApiError(409, 'USER_DUPLICATE_USERNAME', `Tên đăng nhập '${username}' đã tồn tại.`)
  }
  const rolesRaw = Array.isArray(body.roles) ? body.roles.map(r => String(r).toUpperCase()) : []
  const validRoles: RoleCode[] = ['ADMIN', 'CLINICIAN', 'TECHNICIAN', 'RADIOLOGIST', 'APPROVER']
  const roles = Array.from(new Set(rolesRaw)).filter(r => validRoles.includes(r as RoleCode)) as RoleCode[]
  if (roles.length === 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Tài khoản phải được gán ít nhất 1 vai trò hợp lệ.')
  }
  const departmentId = body.department_id == null || body.department_id === '' ? null : Number(body.department_id)
  if (departmentId != null && !departments.some(d => d.id === departmentId)) {
    throw new ApiError(422, 'USER_DEPARTMENT_NOT_FOUND', `Không tìm thấy khoa/phòng id=${departmentId}.`)
  }

  const created: AdminUserDto = {
    id: userSeq++,
    username,
    full_name: str(body.full_name)!,
    email: str(body.email),
    department_id: departmentId,
    is_active: body.is_active === false ? false : true,
    created_at: new Date().toISOString(),
    roles: roles.sort(),
  }
  users.push(created)
  userPasswords.set(created.id, password)

  recordAudit({
    action: 'CREATE',
    entityType: 'APP_USER',
    entityId: created.id,
    after: { username: created.username, full_name: created.full_name, roles: created.roles, is_active: created.is_active },
  })
  return { ...created, roles: [...created.roles] }
}

function updateAdminUser(id: number, body: Record<string, unknown>): AdminUserDto {
  requireAdmin()
  const user = users.find(u => u.id === id)
  if (!user) throw new ApiError(404, 'USER_NOT_FOUND', `Không tìm thấy tài khoản id=${id}.`)

  const before = {
    full_name: user.full_name,
    email: user.email,
    department_id: user.department_id,
    is_active: user.is_active,
    roles: [...user.roles],
  }

  const nextActive = typeof body.is_active === 'boolean' ? body.is_active : user.is_active
  let nextRoles = [...user.roles]
  if (Array.isArray(body.roles)) {
    const validRoles: RoleCode[] = ['ADMIN', 'CLINICIAN', 'TECHNICIAN', 'RADIOLOGIST', 'APPROVER']
    nextRoles = Array.from(new Set(body.roles.map(r => String(r).toUpperCase())))
      .filter(r => validRoles.includes(r as RoleCode)) as RoleCode[]
    if (nextRoles.length === 0) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Tài khoản phải có ít nhất 1 vai trò.')
    }
  }

  if (user.id === currentUserId && (!nextActive || !nextRoles.includes('ADMIN'))) {
    throw new ApiError(409, 'ADMIN_SELF_LOCK_FORBIDDEN', 'Không thể tự khóa tài khoản hoặc tự gỡ vai trò ADMIN của chính bạn.')
  }
  if (user.id === currentUserId && Array.isArray(body.roles)
    && [...nextRoles].sort().join(',') !== [...user.roles].sort().join(',')) {
    throw new ApiError(409, 'ADMIN_SELF_ROLE_CHANGE_FORBIDDEN', 'Không thể tự thay đổi vai trò của chính bạn; hãy nhờ quản trị viên khác thực hiện.')
  }
  if (user.is_active && user.roles.includes('ADMIN') && (!nextActive || !nextRoles.includes('ADMIN'))) {
    const activeAdmins = users.filter(u => u.is_active && u.roles.includes('ADMIN')).length
    if (activeAdmins <= 1) {
      throw new ApiError(409, 'LAST_ADMIN_PROTECTED', 'Hệ thống phải còn ít nhất một tài khoản ADMIN đang hoạt động.')
    }
  }

  if ('full_name' in body && str(body.full_name)) user.full_name = str(body.full_name)!
  if ('email' in body) user.email = str(body.email)
  if (body.clear_department === true) {
    user.department_id = null
  } else if ('department_id' in body && body.department_id !== undefined) {
    const deptId = body.department_id == null || body.department_id === '' ? null : Number(body.department_id)
    if (deptId != null && !departments.some(d => d.id === deptId)) {
      throw new ApiError(422, 'USER_DEPARTMENT_NOT_FOUND', `Không tìm thấy khoa/phòng id=${deptId}.`)
    }
    user.department_id = deptId
  }
  user.roles = nextRoles.sort()
  user.is_active = nextActive

  recordAudit({
    action: 'UPDATE',
    entityType: 'APP_USER',
    entityId: user.id,
    before,
    after: {
      full_name: user.full_name,
      email: user.email,
      department_id: user.department_id,
      is_active: user.is_active,
      roles: [...user.roles],
    },
  })
  return { ...user, roles: [...user.roles] }
}

function resetAdminUserPassword(id: number, body: Record<string, unknown>) {
  requireAdmin()
  const user = users.find(u => u.id === id)
  if (!user) throw new ApiError(404, 'USER_NOT_FOUND', `Không tìm thấy tài khoản id=${id}.`)
  const newPassword = String(body.new_password ?? '')
  if (newPassword.length < 8) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Mật khẩu mới phải có ít nhất 8 ký tự.')
  }
  userPasswords.set(user.id, newPassword)
  recordAudit({
    action: 'UPDATE',
    entityType: 'APP_USER',
    entityId: user.id,
    after: { username: user.username, password_reset: true },
  })
}

function createAdminDepartment(body: Record<string, unknown>): AdminDepartmentDto {
  requireAdmin()
  requireFields(body, ['code', 'name', 'type'])
  const code = str(body.code)!.toUpperCase()
  if (departments.some(d => d.code.toUpperCase() === code)) {
    throw new ApiError(409, 'DEPARTMENT_DUPLICATE_CODE', `Mã khoa/nhóm '${code}' đã tồn tại.`)
  }
  const type = String(body.type).toUpperCase() as 'KHOA' | 'NHOM'
  const parentId = body.parent_id == null || body.parent_id === '' ? null : Number(body.parent_id)
  if (type === 'NHOM' && parentId == null) {
    throw new ApiError(422, 'DEPARTMENT_PARENT_REQUIRED', 'Nhóm chuyên môn phải thuộc một khoa cha.')
  }
  if (parentId != null && !departments.some(d => d.id === parentId)) {
    throw new ApiError(422, 'DEPARTMENT_PARENT_NOT_FOUND', `Không tìm thấy khoa cha id=${parentId}.`)
  }
  const created: AdminDepartmentDto = {
    id: departmentSeq++,
    code,
    name: str(body.name)!,
    parent_id: parentId,
    type,
    sort_order: Number(body.sort_order ?? 0),
    is_active: body.is_active === false ? false : true,
  }
  departments.push(created)
  return { ...created }
}

function updateAdminDepartment(id: number, body: Record<string, unknown>): AdminDepartmentDto {
  requireAdmin()
  const dept = departments.find(d => d.id === id)
  if (!dept) throw new ApiError(404, 'DEPARTMENT_NOT_FOUND', `Không tìm thấy khoa/nhóm id=${id}.`)
  const nextType = (body.type ? String(body.type).toUpperCase() : dept.type) as 'KHOA' | 'NHOM'
  const nextParentId = body.clear_parent === true
    ? null
    : body.parent_id !== undefined
      ? (body.parent_id == null || body.parent_id === '' ? null : Number(body.parent_id))
      : dept.parent_id
  if (nextParentId === id) {
    throw new ApiError(422, 'DEPARTMENT_INVALID_PARENT', 'Khoa/nhóm không thể tự chọn chính mình làm khoa cha.')
  }
  if (nextType === 'NHOM' && nextParentId == null) {
    throw new ApiError(422, 'DEPARTMENT_PARENT_REQUIRED', 'Nhóm chuyên môn phải thuộc một khoa cha.')
  }
  if ('name' in body && str(body.name)) dept.name = str(body.name)!
  dept.type = nextType
  dept.parent_id = nextParentId
  if (body.sort_order != null) dept.sort_order = Number(body.sort_order)
  if (typeof body.is_active === 'boolean') dept.is_active = body.is_active
  return { ...dept }
}

function createAdminDevice(body: Record<string, unknown>): AdminDeviceDto {
  requireAdmin()
  requireFields(body, ['code', 'name', 'modality', 'department_id'])
  const code = str(body.code)!.toUpperCase()
  if (devices.some(d => d.code.toUpperCase() === code)) {
    throw new ApiError(409, 'DEVICE_DUPLICATE_CODE', `Mã máy chụp '${code}' đã tồn tại.`)
  }
  const departmentId = Number(body.department_id)
  if (!departments.some(d => d.id === departmentId)) {
    throw new ApiError(422, 'DEVICE_DEPARTMENT_NOT_FOUND', `Không tìm thấy khoa/nhóm id=${departmentId}.`)
  }
  const created: AdminDeviceDto = {
    id: deviceSeq++,
    code,
    name: str(body.name)!,
    modality: String(body.modality).toUpperCase() as Modality,
    department_id: departmentId,
    ae_title: str(body.ae_title),
    station_name: str(body.station_name),
    is_active: body.is_active === false ? false : true,
  }
  devices.push(created)
  return { ...created }
}

function updateAdminDevice(id: number, body: Record<string, unknown>): AdminDeviceDto {
  requireAdmin()
  const dev = devices.find(d => d.id === id)
  if (!dev) throw new ApiError(404, 'DEVICE_NOT_FOUND', `Không tìm thấy máy chụp id=${id}.`)
  if ('name' in body && str(body.name)) dev.name = str(body.name)!
  if (body.modality) dev.modality = String(body.modality).toUpperCase() as Modality
  if (body.department_id != null) {
    const departmentId = Number(body.department_id)
    if (!departments.some(d => d.id === departmentId)) {
      throw new ApiError(422, 'DEVICE_DEPARTMENT_NOT_FOUND', `Không tìm thấy khoa/nhóm id=${departmentId}.`)
    }
    dev.department_id = departmentId
  }
  if ('ae_title' in body) dev.ae_title = str(body.ae_title)
  if ('station_name' in body) dev.station_name = str(body.station_name)
  if (typeof body.is_active === 'boolean') dev.is_active = body.is_active
  return { ...dev }
}

function createAdminServiceItem(body: Record<string, unknown>): AdminServiceItemDto {
  requireAdmin()
  requireFields(body, ['code', 'name', 'modality'])
  const code = str(body.code)!.toUpperCase()
  if (serviceItems.some(s => s.code.toUpperCase() === code)) {
    throw new ApiError(409, 'SERVICE_ITEM_DUPLICATE_CODE', `Mã dịch vụ '${code}' đã tồn tại.`)
  }
  const created: AdminServiceItemDto = {
    id: serviceItemSeq++,
    code,
    name: str(body.name)!,
    modality: String(body.modality).toUpperCase() as Modality,
    body_part: str(body.body_part) ?? '',
    is_active: body.is_active === false ? false : true,
  }
  serviceItems.push(created)
  return { ...created }
}

function updateAdminServiceItem(id: number, body: Record<string, unknown>): AdminServiceItemDto {
  requireAdmin()
  const item = serviceItems.find(s => s.id === id)
  if (!item) throw new ApiError(404, 'SERVICE_ITEM_NOT_FOUND', `Không tìm thấy dịch vụ id=${id}.`)
  if ('name' in body && str(body.name)) item.name = str(body.name)!
  if (body.modality) item.modality = String(body.modality).toUpperCase() as Modality
  if ('body_part' in body) item.body_part = str(body.body_part) ?? ''
  if (typeof body.is_active === 'boolean') item.is_active = body.is_active
  return { ...item }
}

function toBedOverview(b: MockBed): AdminBedOverviewDto {
  const open = b.is_occupied ? openAssignmentOfBed(b.id) : undefined
  const patient = open ? patients.find(p => p.id === open.patient_id) : undefined
  return {
    id: b.id,
    room_id: b.room_id,
    code: b.code,
    bed_no: b.bed_no,
    is_active: b.is_active,
    is_occupied: b.is_occupied,
    occupant: open
      ? {
          assignment_id: open.id,
          patient_id: open.patient_id,
          patient_code: patient?.patient_code ?? `BN#${open.patient_id}`,
          patient_name: patient?.full_name ?? 'Không rõ',
          visit_code: open.visit_code,
          assigned_at: open.assigned_at,
        }
      : null,
  }
}

function toRoomOverview(r: MockRoom): AdminRoomOverviewDto {
  return {
    id: r.id,
    code: r.code,
    floor_no: r.floor_no,
    department_id: r.department_id,
    is_active: r.is_active,
    is_full: r.is_full,
    beds: beds
      .filter(b => b.room_id === r.id)
      .sort((a, b) => a.bed_no - b.bed_no)
      .map(toBedOverview),
  }
}

function listAdminRooms(query: Record<string, QueryValue>): AdminRoomOverviewDto[] {
  requireAdmin()
  const departmentId = query.department_id != null && query.department_id !== '' ? Number(query.department_id) : null
  return rooms
    .filter(r => departmentId == null || r.department_id === departmentId)
    .sort((a, b) => a.floor_no - b.floor_no || a.code.localeCompare(b.code))
    .map(toRoomOverview)
}

function createAdminRoom(body: Record<string, unknown>): AdminRoomOverviewDto {
  requireAdmin()
  requireFields(body, ['code', 'department_id'])
  const code = str(body.code)!
  if (!isValidRoomCode(code)) {
    unprocessable('ROOM_CODE_INVALID', `Mã buồng '${code}' sai quy tắc (tầng + số phòng 2 chữ số, ví dụ 103, 1103).`)
  }
  if (rooms.some(r => r.code === code)) {
    throw new ApiError(409, 'ROOM_DUPLICATE_CODE', `Mã buồng '${code}' đã tồn tại.`)
  }
  const departmentId = Number(body.department_id)
  if (!departments.some(d => d.id === departmentId)) {
    unprocessable('ROOM_DEPARTMENT_NOT_FOUND', `Không tìm thấy khoa id=${departmentId}.`)
  }
  const initialBeds = body.initial_bed_count == null ? 0 : Number(body.initial_bed_count)
  if (Number.isNaN(initialBeds) || initialBeds < 0 || initialBeds > 20) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Số giường khởi tạo phải từ 0 đến 20.')
  }
  const room: MockRoom = {
    id: roomSeq++,
    code,
    floor_no: floorOf(code)!,
    department_id: departmentId,
    is_active: body.is_active === false ? false : true,
    is_full: false,
  }
  rooms.push(room)
  for (let n = 1; n <= initialBeds; n++) {
    beds.push({
      id: bedSeq++,
      room_id: room.id,
      code: `${room.code}.${n}`,
      bed_no: n,
      is_active: true,
      is_occupied: false,
    })
  }
  return toRoomOverview(room)
}

function updateAdminRoom(id: number, body: Record<string, unknown>): AdminRoomOverviewDto {
  requireAdmin()
  const room = rooms.find(r => r.id === id)
  if (!room) throw new ApiError(404, 'ROOM_NOT_FOUND', `Không tìm thấy buồng id=${id}.`)
  if (body.is_active === false && beds.some(b => b.room_id === id && b.is_occupied)) {
    throw new ApiError(409, 'ROOM_HAS_OCCUPIED_BEDS', `Buồng ${room.code} đang có bệnh nhân nằm, cần trả giường trước.`)
  }
  if (body.department_id != null) {
    const departmentId = Number(body.department_id)
    if (!departments.some(d => d.id === departmentId)) {
      unprocessable('ROOM_DEPARTMENT_NOT_FOUND', `Không tìm thấy khoa id=${departmentId}.`)
    }
    room.department_id = departmentId
  }
  if (typeof body.is_active === 'boolean') room.is_active = body.is_active
  return toRoomOverview(room)
}

function createAdminBed(roomId: number, body: Record<string, unknown>): AdminBedOverviewDto {
  requireAdmin()
  const room = rooms.find(r => r.id === roomId)
  if (!room) throw new ApiError(404, 'ROOM_NOT_FOUND', `Không tìm thấy buồng id=${roomId}.`)
  const bedNo = Number(body.bed_no)
  if (!Number.isInteger(bedNo) || bedNo < 1) {
    unprocessable('BED_CODE_INVALID', 'Số giường phải là số nguyên >= 1.')
  }
  const code = `${room.code}.${bedNo}`
  if (beds.some(b => b.code === code)) {
    throw new ApiError(409, 'BED_DUPLICATE_CODE', `Giường '${code}' đã tồn tại.`)
  }
  const created: MockBed = {
    id: bedSeq++,
    room_id: room.id,
    code,
    bed_no: bedNo,
    is_active: body.is_active === false ? false : true,
    is_occupied: false,
  }
  beds.push(created)
  recomputeRoomFull(room.id)
  return toBedOverview(created)
}

function updateAdminBed(id: number, body: Record<string, unknown>): AdminBedOverviewDto {
  requireAdmin()
  const bed = beds.find(b => b.id === id)
  if (!bed) throw new ApiError(404, 'BED_NOT_FOUND', `Không tìm thấy giường id=${id}.`)
  if (body.is_active === false && bed.is_occupied) {
    throw new ApiError(409, 'BED_CURRENTLY_OCCUPIED', `Giường ${bed.code} đang có bệnh nhân nằm, cần trả giường trước khi bảo trì.`)
  }
  if (typeof body.is_active === 'boolean') bed.is_active = body.is_active
  recomputeRoomFull(bed.room_id)
  return toBedOverview(bed)
}

/* ------------------------------------------------------------------- Client */

/**
 * Body JSON đi qua mạng thật bị `JSON.stringify` bỏ các khóa mang giá trị `undefined`. Mock nhận thẳng
 * object nên phải làm y như vậy — nếu không, các nhánh `'x' in body` sẽ coi khóa `undefined` là "gửi
 * null" và xóa mất dữ liệu (ví dụ khóa tài khoản làm mất email, sửa địa chỉ làm mất ngày sinh).
 * Chỉ áp cho object/mảng thuần; FormData, Blob, File… giữ nguyên.
 */
function asSentOverWire(body: unknown): unknown {
  if (body === null || typeof body !== 'object') return body
  const proto = Object.getPrototypeOf(body)
  if (!Array.isArray(body) && proto !== Object.prototype && proto !== null) return body
  return JSON.parse(JSON.stringify(body))
}

export function createMockClient(): HttpClient {
  async function handle(rawReq: HttpRequest): Promise<unknown> {
    const req: HttpRequest = { ...rawReq, body: asSentOverWire(rawReq.body) }
    await delay()
    const { method, path } = req
    const query = req.query ?? {}
    let m: Record<string, string> | null

    if (method === 'POST' && path === '/auth/login') {
      const { username, password } = req.body as { username: string; password: string }
      const normalized = username.trim().toLowerCase()
      const user = users.find(u => u.username === normalized)
      const expectedPassword = user ? (userPasswords.get(user.id) ?? DEMO_PASSWORD) : null
      if (!user || !user.is_active || password !== expectedPassword) {
        recordAudit({
          action: 'LOGIN_FAILED',
          entityType: 'APP_USER',
          entityId: user?.id ?? null,
          actorUsername: normalized || 'unknown',
          actorUserId: user?.id ?? null,
          after: { attempted_action: 'LOGIN', error_code: 'UNAUTHORIZED' },
        })
        throw new ApiError(401, 'UNAUTHORIZED', 'Tên đăng nhập hoặc mật khẩu không đúng.')
      }
      currentUserId = user.id
      recordAudit({
        action: 'LOGIN',
        entityType: 'APP_USER',
        entityId: user.id,
        after: { roles: user.roles },
      })
      const res: LoginResponseDto = {
        access_token: `mock.${user.username}.${Date.now()}`,
        token_type: 'Bearer',
        expires_in: 3600,
        user: {
          id: user.id,
          username: user.username,
          full_name: user.full_name,
          email: user.email ?? undefined,
          department_id: user.department_id,
          roles: [...user.roles],
        },
      }
      return res
    }

    if (method === 'POST' && path === '/auth/logout') {
      currentUserId = null
      return undefined
    }

    if (method === 'GET' && path === '/auth/me') {
      requireAuth()
      const u = users.find(x => x.id === currentUserId)!
      return {
        id: u.id,
        username: u.username,
        full_name: u.full_name,
        email: u.email ?? undefined,
        department_id: u.department_id,
        roles: [...u.roles],
      }
    }

    requireAuth()

    // `POST /client-logs`: mock không có file log thật, chỉ in ra console cho đúng hành vi.
    if (method === 'POST' && path === '/client-logs') {
      console.error('[mock client-log]', req.body)
      return undefined
    }

    // Danh mục công khai không lộ trường chỉ dành cho màn quản trị (is_active, station_name).
    const stripAdminFields = (o: object, ...keys: string[]): Record<string, unknown> => {
      const copy: Record<string, unknown> = { ...(o as Record<string, unknown>) }
      for (const k of keys) delete copy[k]
      return copy
    }
    if (method === 'GET' && path === '/departments') {
      return departments.filter(d => d.is_active).map(d => stripAdminFields(d, 'is_active'))
    }
    if (method === 'GET' && path === '/devices') {
      return devices.filter(d => d.is_active).map(d => stripAdminFields(d, 'is_active', 'station_name'))
    }
    if (method === 'GET' && path === '/service-items') {
      return serviceItems.filter(s => s.is_active).map(s => stripAdminFields(s, 'is_active'))
    }

    /* ---------------------- Quản trị hệ thống, Audit Log & Lệch HIS-RIS */

    if (method === 'GET' && path === '/audit-logs') return listAuditLogs(query)

    // `/identity-conflicts*` nằm ở khối "Lệch dữ liệu HIS ↔ RIS" bên dưới (một nguồn duy nhất,
    // chép đúng IdentityConflictServiceImpl); màn quản trị dùng chung các route đó.

    if (method === 'GET' && path === '/admin/users') return listAdminUsers(query)
    if (method === 'POST' && path === '/admin/users') return createAdminUser(req.body as Record<string, unknown>)
    if ((m = matchPath('/admin/users/:id', path)) && method === 'PATCH') {
      return updateAdminUser(Number(m.id), req.body as Record<string, unknown>)
    }
    if ((m = matchPath('/admin/users/:id/reset-password', path)) && method === 'POST') {
      resetAdminUserPassword(Number(m.id), req.body as Record<string, unknown>)
      return undefined
    }

    if (method === 'GET' && path === '/admin/departments') {
      requireAdmin()
      return [...departments]
        .sort((a, b) => (a.parent_id ?? 0) - (b.parent_id ?? 0) || a.sort_order - b.sort_order || a.id - b.id)
        .map(d => ({ ...d }))
    }
    if (method === 'POST' && path === '/admin/departments') {
      return createAdminDepartment(req.body as Record<string, unknown>)
    }
    if ((m = matchPath('/admin/departments/:id', path)) && method === 'PATCH') {
      return updateAdminDepartment(Number(m.id), req.body as Record<string, unknown>)
    }

    if (method === 'GET' && path === '/admin/devices') {
      requireAdmin()
      return [...devices]
        .sort((a, b) => a.department_id - b.department_id || a.code.localeCompare(b.code))
        .map(d => ({ ...d }))
    }
    if (method === 'POST' && path === '/admin/devices') {
      return createAdminDevice(req.body as Record<string, unknown>)
    }
    if ((m = matchPath('/admin/devices/:id', path)) && method === 'PATCH') {
      return updateAdminDevice(Number(m.id), req.body as Record<string, unknown>)
    }

    if (method === 'GET' && path === '/admin/service-items') {
      requireAdmin()
      return [...serviceItems]
        .sort((a, b) => a.modality.localeCompare(b.modality) || a.code.localeCompare(b.code))
        .map(s => ({ ...s }))
    }
    if (method === 'POST' && path === '/admin/service-items') {
      return createAdminServiceItem(req.body as Record<string, unknown>)
    }
    if ((m = matchPath('/admin/service-items/:id', path)) && method === 'PATCH') {
      return updateAdminServiceItem(Number(m.id), req.body as Record<string, unknown>)
    }

    if (method === 'GET' && path === '/admin/rooms') return listAdminRooms(query)
    if (method === 'POST' && path === '/admin/rooms') {
      return createAdminRoom(req.body as Record<string, unknown>)
    }
    if ((m = matchPath('/admin/rooms/:id', path)) && method === 'PATCH') {
      return updateAdminRoom(Number(m.id), req.body as Record<string, unknown>)
    }
    if ((m = matchPath('/admin/rooms/:id/beds', path)) && method === 'POST') {
      return createAdminBed(Number(m.id), req.body as Record<string, unknown>)
    }
    if ((m = matchPath('/admin/beds/:id', path)) && method === 'PATCH') {
      return updateAdminBed(Number(m.id), req.body as Record<string, unknown>)
    }

    /* --------------------------- Buồng / giường (doc/17-quan-ly-buong-giuong.md) */

    if (method === 'GET' && path === '/rooms') return listRooms(query)

    if ((m = matchPath('/rooms/:id/beds', path)) && method === 'GET') {
      return listBeds(Number(m.id), query)
    }

    if ((m = matchPath('/beds/:id/assignments', path)) && method === 'POST') {
      requireBedPermission()
      return assignBed(Number(m.id), req.body as Record<string, unknown>)
    }

    if ((m = matchPath('/beds/:id/release', path)) && method === 'POST') {
      requireBedPermission()
      return releaseBed(Number(m.id))
    }

    /* ------------------------------- Ghi dữ liệu: bệnh nhân và chỉ định (Task 7) */

    if (method === 'POST' && path === '/patients') {
      return createPatient(req.body as Record<string, unknown>)
    }

    if ((m = matchPath('/patients/:id', path)) && method === 'GET') {
      const id = Number(m.id)
      if (!patients.some(p => p.id === id)) {
        throw new ApiError(404, 'PATIENT_NOT_FOUND', `Không tìm thấy bệnh nhân id=${id}.`)
      }
      return patientDto(id)
    }

    if ((m = matchPath('/patients/:id/timeline', path)) && method === 'GET') {
      return patientTimeline(Number(m.id))
    }

    if ((m = matchPath('/patients/:id', path)) && method === 'PATCH') {
      return updatePatient(Number(m.id), req.body as Record<string, unknown>)
    }

    if (method === 'POST' && path === '/imaging-orders') {
      return createImagingOrder(req.body as Record<string, unknown>)
    }

    if ((m = matchPath('/imaging-orders/:id', path)) && method === 'PATCH') {
      return updateImagingOrder(Number(m.id), req.body as Record<string, unknown>)
    }

    if ((m = matchPath('/imaging-orders/:id/studies', path)) && method === 'POST') {
      return addStudyToOrder(Number(m.id), req.body as Record<string, unknown>)
    }

    if ((m = matchPath('/studies/:id', path)) && method === 'PATCH') {
      return updateStudy(Number(m.id), req.body as Record<string, unknown>)
    }

    if (method === 'GET' && path === '/imaging-orders') {
      return listImagingOrders(query)
    }

    if (method === 'GET' && path === '/patients') {
      return listPatients(query)
    }

    if (method === 'GET' && path === '/studies') return listStudies(query)

    if (method === 'GET' && path === '/studies/status-counts') {
      // Cùng bộ lọc với worklist, bỏ tab/trạng thái — khớp backend `StudyServiceImpl.getStatusCounts`.
      const rows = filterWorklistRows(query, { ignoreTabStatus: true })
      const by: Record<string, number> = {}
      for (const r of rows) by[r.study.status] = (by[r.study.status] ?? 0) + 1
      const res: StatusCountsDto = { total: rows.length, by_status: by }
      return res
    }

    if (method === 'GET' && path === '/wards') {
      return wardTree(query)
    }

    if ((m = matchPath('/studies/:id/status-history', path)) && method === 'GET') {
      const id = Number(m.id)
      return history.filter(h => h.study_id === id).sort((a, b) => b.id - a.id)
    }

    if ((m = matchPath('/studies/:id/reports/current', path))) {
      const id = Number(m.id)
      if (method === 'GET') {
        const r = currentReportOf(id)
        if (!r) throw new ApiError(404, 'REPORT_NOT_FOUND', 'Ca chụp chưa có báo cáo.')
        return r
      }
      if (method === 'PUT') {
        // Cùng thứ tự kiểm với ReportServiceImpl.updateCurrent của backend.
        const study = studies.find(s => s.id === id)
        if (!study) throw new ApiError(404, 'STUDY_NOT_FOUND', 'Không tìm thấy ca chụp.')
        const r = currentReportOf(id)
        if (!r) throw new ApiError(404, 'REPORT_NOT_FOUND', `Ca chụp id=${id} chưa có báo cáo.`)
        if (study.reading_user?.id == null || study.reading_user.id !== currentUserId) {
          throw new ApiError(403, 'REPORT_NOT_HOLDER', 'Chỉ người đang giữ ca (đang đọc) được lưu báo cáo.')
        }
        if (study.status !== 'READING') {
          throw new ApiError(409, 'STUDY_NOT_READING', 'Ca chụp không ở trạng thái READING.')
        }
        if (r.status !== 'DRAFT' && r.status !== 'RETURNED') {
          throw new ApiError(409, 'REPORT_NOT_DRAFT', 'Báo cáo hiện hành không còn là DRAFT hoặc RETURNED.')
        }
        const body = req.body as ReportWriteDto
        r.technique = body.technique ?? null
        r.findings = body.findings ?? null
        r.diagnosis = body.diagnosis ?? null
        r.conclusion = body.conclusion ?? null
        r.recommendation = body.recommendation ?? null
        return r
      }
    }

    if ((m = matchPath('/studies/:id/transitions', path)) && method === 'POST') {
      return applyTransition(Number(m.id), req.body as TransitionRequestDto)
    }

    if ((m = matchPath('/studies/:id/viewer-link', path)) && method === 'GET') {
      const id = Number(m.id)
      const s = studies.find(x => x.id === id)
      if (!s) throw new ApiError(404, 'STUDY_NOT_FOUND', 'Không tìm thấy ca chụp.')
      if (!s.study_instance_uid) {
        throw new ApiError(422, 'STUDY_NO_DICOM_IMAGE', 'Ca chụp chưa có ảnh trong PACS (study_instance_uid is null).')
      }
      const configured = typeof window !== 'undefined' ? getSystemConfig().neuroviewBaseUrl : ''
      const base = resolveUrlForActiveHost(configured || import.meta.env.VITE_OHIF_BASE_URL || 'http://127.0.0.1:8899')
      // Route /mo-ca?uid=<uid> tren NeuroView (:8899) tra cuu ca vua nap trong du_lieu/ va 302 sang
      // /segmentation/dicomjson?url=...&StudyInstanceUIDs=<uid>; ca mau chua nap rieng thi 302 ve '/'
      // de giu nguyen thiet ke HomeRedirectRoute goc.
      const viewerUrl = `${base.replace(/\/$/, '')}/mo-ca?uid=${encodeURIComponent(s.study_instance_uid)}`
      const order = orders.find(o => o.id === s.order_id)
      recordAudit({
        action: 'VIEW_IMAGE',
        entityType: 'STUDY',
        entityId: s.id,
        patientId: order?.patient_id ?? 1,
        after: { study_instance_uid: s.study_instance_uid, viewer_url: viewerUrl },
      })
      return {
        study_id: s.id,
        patient_id: order?.patient_id ?? 1,
        study_instance_uid: s.study_instance_uid,
        viewer_url: viewerUrl,
      }
    }

    if ((m = matchPath('/studies/:id', path)) && method === 'GET') {
      const s = studies.find(x => x.id === Number(m!.id))
      if (!s) throw new ApiError(404, 'STUDY_NOT_FOUND', 'Không tìm thấy ca chụp.')
      return rowOf(s)
    }

    if ((m = matchPath('/patients/:id/print-events', path)) && method === 'POST') {
      // Backend ghi audit_log action PRINT kem patient_id; mock chi ghi ra console de kiem chung.
      const body = req.body as { study_id: number; sections: string[] }
      const patient = patients.find(p => p.id === Number(m!.id))
      if (!patient) throw new ApiError(404, 'PATIENT_NOT_FOUND', 'Không tìm thấy bệnh nhân.')
      recordAudit({
        action: 'PRINT',
        entityType: 'REPORT',
        entityId: body.study_id,
        patientId: patient.id,
        after: { study_id: body.study_id, sections: body.sections },
      })
      return undefined
    }

    if (method === 'POST' && path === '/patients/export-events') {
      const body = req.body as {
        target: 'PATIENTS' | 'STUDIES'
        mode: 'EXPORT' | 'PRINT'
        row_count?: number
        patient_id?: number | null
      }
      if (body.patient_id != null && !patients.some(p => p.id === body.patient_id)) {
        throw new ApiError(404, 'PATIENT_NOT_FOUND', 'Không tìm thấy bệnh nhân.')
      }
      recordAudit({
        action: body.mode === 'PRINT' ? 'PRINT' : 'EXPORT',
        entityType: body.target === 'PATIENTS' ? 'PATIENT' : 'STUDY',
        patientId: body.patient_id ?? null,
        after: { target: body.target, mode: body.mode, row_count: body.row_count ?? 0 },
      })
      return undefined
    }

    /* ------------------------- Lệch dữ liệu HIS ↔ RIS (doc/04 mục 8) */

    if (method === 'GET' && path === '/identity-conflicts') {
      requireConflictPermission()
      return listConflicts(query)
    }

    if ((m = matchPath('/identity-conflicts/:id/resolution', path)) && method === 'POST') {
      requireConflictPermission()
      return resolveConflictRecord(Number(m.id), req.body as Record<string, unknown>)
    }

    if ((m = matchPath('/identity-conflicts/:id', path)) && method === 'GET') {
      requireConflictPermission()
      return conflictDto(findConflict(Number(m.id)))
    }

    if ((m = matchPath('/imaging-orders/:id/clinical-snapshot', path)) && method === 'GET') {
      const id = Number(m.id)
      const snap = clinicalSnapshots.get(id)
      if (!snap) {
        throw new ApiError(404, 'CLINICAL_SNAPSHOT_NOT_FOUND', `Chỉ định id=${id} chưa có dữ liệu lâm sàng.`)
      }
      return clinicalSnapshotDto(snap)
    }

    if ((m = matchPath('/imaging-orders/:id/clinical-snapshot', path)) && method === 'PUT') {
      return updateClinicalSnapshot(Number(m.id), req.body as Record<string, unknown>)
    }

    if ((m = matchPath('/imaging-orders/:id/clinical-snapshot/versions', path)) && method === 'GET') {
      return listClinicalVersions(Number(m.id))
    }

    if ((m = matchPath('/imaging-orders/:id/clinical-snapshot/versions/:versionNo', path)) && method === 'GET') {
      return getClinicalVersion(Number(m.id), Number(m.versionNo))
    }

    throw new ApiError(404, 'NOT_FOUND', `Mock server chưa cài endpoint ${method} ${path}.`)
  }

  function escapeCsvCell(raw: string | number | null | undefined): string {
    if (raw == null || raw === '') return ''
    let val = String(raw)
    const first = val.charAt(0)
    if (first === '=' || first === '+' || first === '-' || first === '@') {
      val = `'${val}`
    }
    if (val.includes(',') || val.includes('"') || val.includes('\n') || val.includes('\r')) {
      return `"${val.replace(/"/g, '""')}"`
    }
    return val
  }

  function buildCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map(r => r.map(escapeCsvCell).join(',')),
    ]
    return `\uFEFF${lines.join('\r\n')}\r\n`
  }

  function stampFileDate(): string {
    const d = new Date()
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}${m}${day}`
  }

  function formatAgeCell(age: number | null | undefined, approximate?: boolean): string {
    if (age == null) return '—'
    return approximate ? `~${age}` : String(age)
  }

  /** Mô phỏng thanh tiến độ: gửi vài mốc trước khi trả kết quả. */
  async function fakeProgress(onProgress?: (ratio: number) => void) {
    if (!onProgress) return
    for (const ratio of [0.2, 0.55, 0.85]) {
      onProgress(ratio)
      await new Promise<void>(r => setTimeout(r, LATENCY_MS / 2))
    }
  }

  return {
    request: async <T,>(req: HttpRequest) => {
      const result = (await handle(req)) as T
      if (req.method !== 'GET') saveMockState()
      return result
    },

    requestUpload: async <T,>(req: HttpUploadRequest): Promise<T> => {
      await delay()
      requireAuth()
      const m = matchPath('/studies/:id/images', req.path)
      if (m && req.method === 'POST') {
        await fakeProgress(req.onProgress)
        const result = await uploadStudyImages(Number(m.id), req.form)
        saveMockState()
        req.onProgress?.(1)
        return result as T
      }
      throw new ApiError(404, 'NOT_FOUND', `Mock server chưa cài endpoint tải file ${req.method} ${req.path}.`)
    },

    requestBlob: async (req: HttpRequest) => {
      await delay()
      requireAuth()
      const query = req.query ?? {}

      if (req.method === 'GET' && req.path === '/studies/export') {
        const page = listStudies({ ...query, page: 1, page_size: 5000 })
        const items = page.items
        const distinctPatientIds = Array.from(new Set(items.map(r => r.patient.id)))
        const singlePatientId = distinctPatientIds.length === 1 ? distinctPatientIds[0] : null

        console.info('[mock] audit_log EXPORT', {
          entity_type: 'STUDY',
          row_count: items.length,
          patient_id: singlePatientId,
        })

        const csv = buildCsv(
          [
            'STT', 'Mã hồ sơ', 'Trạng thái', 'Mã phiếu', 'Mã LSVV', 'Loại BN',
            'Mã bệnh nhân', 'Họ tên', 'Ngày sinh', 'Tuổi', 'Giới tính', 'Số BHXH',
            'Dịch vụ chỉ định', 'Modality', 'Bộ phận chụp', 'Máy chụp',
            'Bác sĩ chỉ định', 'Chẩn đoán lâm sàng', 'Kết luận',
            'Thời gian lên lịch', 'Thời gian bắt đầu', 'Thời gian hoàn thành',
          ],
          items.map((r, i) => [
            i + 1,
            r.study.accession_number,
            r.study.status,
            r.order.order_code,
            r.order.visit_code,
            r.order.patient_class,
            r.patient.patient_code,
            r.patient.full_name,
            r.patient.date_of_birth,
            formatAgeCell(r.patient.age, r.patient.age_approximate),
            r.patient.gender,
            r.patient.social_insurance_no,
            r.service_item.name,
            r.service_item.modality,
            r.service_item.body_part,
            r.device?.name ?? '',
            r.order.ordering_doctor_name,
            r.order.clinical_diagnosis,
            r.report_summary?.conclusion ?? '',
            r.study.scheduled_at,
            r.study.started_at,
            r.study.completed_at,
          ]),
        )
        return {
          blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }),
          filename: `danh-sach-ca-chup_${stampFileDate()}.csv`,
        }
      }

      if (req.method === 'GET' && req.path === '/patients/export') {
        const q = String(query.q ?? '').trim().toLowerCase()
        const code = String(query.patient_code ?? '').trim().toLowerCase()
        const name = String(query.full_name ?? '').trim().toLowerCase()

        const matched = patients.map(p => patientDto(p.id)).filter(p => {
          if (code && !p.patient_code.toLowerCase().includes(code)) return false
          if (name && !p.full_name.toLowerCase().includes(name)) return false
          if (q) {
            const hit = p.patient_code.toLowerCase().includes(q)
              || p.full_name.toLowerCase().includes(q)
              || (p.social_insurance_no ?? '').toLowerCase().includes(q)
            if (!hit) return false
          }
          return true
        })

        const singlePatientId = matched.length === 1 ? matched[0].id : null
        console.info('[mock] audit_log EXPORT', {
          entity_type: 'PATIENT',
          row_count: matched.length,
          patient_id: singlePatientId,
        })

        const csv = buildCsv(
          [
            'STT', 'Mã bệnh nhân', 'Mã HIS', 'Họ tên', 'Ngày sinh',
            'Độ chính xác NS', 'Tuổi', 'Giới tính', 'Số BHXH', 'Điện thoại', 'Địa chỉ',
          ],
          matched.map((p, i) => [
            i + 1,
            p.patient_code,
            p.his_patient_id,
            p.full_name,
            p.date_of_birth,
            p.dob_precision,
            formatAgeCell(p.age, p.age_approximate),
            p.gender,
            p.social_insurance_no,
            p.phone,
            p.address,
          ]),
        )
        return {
          blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }),
          filename: `danh-sach-benh-nhan_${stampFileDate()}.csv`,
        }
      }

      throw new ApiError(
        501,
        'MOCK_NO_PDF',
        'Mock server không dựng được PDF. Chuyển VITE_API_MODE=live để tải phiếu từ backend, hoặc dùng "In / Lưu PDF" của trình duyệt.',
      )
    },
  }
}
