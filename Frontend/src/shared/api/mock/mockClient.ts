/**
 * Mock server chạy ngay trong trình duyệt. Cài đúng interface `HttpClient` nên khi backend
 * sẵn sàng chỉ cần đổi `VITE_API_MODE=live` là chạy thật, không sửa component hay hook.
 *
 * Đường dẫn, tham số và hình dạng phản hồi bám `doc/api/openapi.yaml`.
 */
import { ApiError, type HttpClient, type HttpRequest, type HttpUploadRequest, type QueryValue } from '../http'
import type {
  BedAssignmentDto, BedDto, ClinicalSnapshotDto, LoginResponseDto, PageDto, ReportDto, ReportWriteDto, RoomDto,
  StatusCountsDto,
  StatusHistoryEntryDto, StudyDto, StudyImageUploadResultDto, TransitionRequestDto, TransitionResultDto,
  WorklistRowDto,
} from '../dto'
import { MAGIC_BYTES, hasDicmMagic, readFileHead } from '@/shared/lib/dicom'
import { isArchive } from '@/shared/lib/dicomFiles'
import { bedBelongsToRoom, isValidBedCode, isValidRoomCode } from '@/shared/lib/roomBed'
import { TRANSITIONS } from '@/shared/lib/stateMachine'
import { getSystemConfig, resolveUrlForActiveHost } from '@/shared/lib/systemConfig'
import type { Modality, RoleCode, StudyStatus } from '@/shared/lib/types'
import {
  AUDIT_LOGS, BED_ASSIGNMENTS, BEDS, CLINICAL_SNAPSHOTS, DEMO_PASSWORD, DEPARTMENTS, DEVICES,
  IDENTITY_CONFLICTS, IMAGING_ORDERS, PATIENTS, REPORTS, ROOMS, SERVICE_ITEMS, STATUS_HISTORY, STUDIES, USERS,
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
const identityConflicts: IdentityConflictDto[] = IDENTITY_CONFLICTS.map(c => ({ ...c }))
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
      identityConflicts,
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
    if (Array.isArray(parsed.identityConflicts)) identityConflicts.splice(0, identityConflicts.length, ...(parsed.identityConflicts as IdentityConflictDto[]))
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
  refill(identityConflicts, IDENTITY_CONFLICTS)
  refill(auditLogs, AUDIT_LOGS)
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
export const mockDbForTests = { studies, reports, rooms, beds, bedAssignments }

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

function listStudies(query: Record<string, QueryValue>): PageDto<WorklistRowDto> {
  // Không truyền `tab` nghĩa là lấy cả hai tab (dùng cho bảng "ca khác của cùng bệnh nhân").
  const tab = query.tab as string | undefined
  const timeField = (query.time_field as string) ?? 'SCHEDULED'
  const statuses = asArray(query.status) as StudyStatus[]
  const deptIds = asNumbers(query.department_id)
  const deviceIds = asNumbers(query.device_id)
  const branch = deptIds.length ? departmentBranch(deptIds) : null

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
      requireRole(isAdmin || isTech, 'Chỉ KTV và Admin được chuyển SCHEDULED → UNREAD.')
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

function createPatient(body: Record<string, unknown>) {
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
  const patient = patients.find(p => p.id === patientId)
  if (!patient) throw new ApiError(404, 'PATIENT_NOT_FOUND', 'Không tìm thấy bệnh nhân.')

  // Khớp PatientServiceImpl.update: ngoài ADMIN/TECHNICIAN, gửi BẤT KỲ trường định danh nào
  // (khác null) là bị từ chối — kể cả khi giá trị không đổi. Frontend vì vậy chỉ gửi trường đã đổi.
  const identityFields = ['full_name', 'date_of_birth', 'dob_precision', 'gender', 'social_insurance_no']
  if (!hasRole('ADMIN') && !hasRole('TECHNICIAN') && identityFields.some(f => body[f] != null)) {
    throw new ApiError(403, 'FORBIDDEN', 'CLINICIAN không được sửa các trường định danh bệnh nhân (D24).')
  }
  const bhxh = str(body.social_insurance_no)
  if (bhxh && patients.some(p => p.id !== patientId && p.social_insurance_no === bhxh)) {
    throw new ApiError(
      409, 'PATIENT_SUSPECTED_DUPLICATE',
      `Mã BHXH "${bhxh}" đã gắn với một bệnh nhân khác — cần đối chiếu.`)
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
  const order = orders.find(o => o.id === orderId)
  if (!order) throw new ApiError(404, 'IMAGING_ORDER_NOT_FOUND', 'Không tìm thấy chỉ định.')
  requireFields(body, ['service_item_id'])
  return buildStudy(orderId, body)
}

/** `PATCH /studies/{id}` theo openapi `StudyUpdate`; `status` không đổi được ở đây. */
function updateStudy(studyId: number, body: Record<string, unknown>) {
  const study = studies.find(s => s.id === studyId)
  if (!study) throw new ApiError(404, 'STUDY_NOT_FOUND', 'Không tìm thấy ca chụp.')

  // Khớp StudyServiceImpl.update: chỉ TECHNICIAN/ADMIN được đặt study_instance_uid.
  if (body.study_instance_uid != null && !hasRole('ADMIN') && !hasRole('TECHNICIAN')) {
    throw new ApiError(403, 'FORBIDDEN', 'Chỉ KTV và Admin được đặt study_instance_uid.')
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

  const matched = patients
    .filter(p => {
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

  if (!hasRole('ADMIN') && !hasRole('TECHNICIAN')) {
    throw new ApiError(403, 'FORBIDDEN', 'Chỉ KTV và Admin được tải ảnh lên PACS.')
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

/* ------------------------------------------------------------------- Client */

export function createMockClient(): HttpClient {
  async function handle(req: HttpRequest): Promise<unknown> {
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

    if (method === 'GET' && path === '/departments') return DEPARTMENTS
    if (method === 'GET' && path === '/devices') return DEVICES
    if (method === 'GET' && path === '/service-items') return SERVICE_ITEMS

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
      const by: Record<string, number> = {}
      for (const s of studies) by[s.status] = (by[s.status] ?? 0) + 1
      const res: StatusCountsDto = { total: studies.length, by_status: by }
      return res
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

    if ((m = matchPath('/imaging-orders/:id/clinical-snapshot', path)) && method === 'GET') {
      const id = Number(m.id)
      const payload = CLINICAL_SNAPSHOTS[id]
      if (!payload) {
        throw new ApiError(404, 'CLINICAL_SNAPSHOT_NOT_FOUND', `Chỉ định id=${id} chưa có dữ liệu lâm sàng.`)
      }
      const res: ClinicalSnapshotDto = {
        order_id: id,
        source: 'SEED',
        fetched_at: '2026-10-31T03:00:00Z',
        payload: payload as unknown as Record<string, unknown>,
      }
      return res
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
    request: <T,>(req: HttpRequest) => handle(req) as Promise<T>,

    requestUpload: async <T,>(req: HttpUploadRequest): Promise<T> => {
      await delay()
      requireAuth()
      const m = matchPath('/studies/:id/images', req.path)
      if (m && req.method === 'POST') {
        await fakeProgress(req.onProgress)
        const result = await uploadStudyImages(Number(m.id), req.form)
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
