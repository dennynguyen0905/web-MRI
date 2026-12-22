/**
 * Mô hình miền của Frontend. Tên trường viết camelCase cho hợp JS, còn **giá trị** của các
 * enum bám đúng mã trong DB/API (`doc/02-erd.md` mục 4.5, `doc/api/openapi.yaml`).
 * Ánh xạ snake_case ↔ camelCase nằm ở `shared/api/mappers.ts`, không rải trong component.
 */

/**
 * 7 mã trạng thái ca chụp theo ERD, khớp `enu.StudyStatus` của backend.
 *
 * `CANCELLED` đã có trong enum backend (giá trị để nhận diện/đếm đủ 7 nhóm ở
 * `GET /studies/status-counts`), nhưng **nhánh T10** (`SCHEDULED → CANCELLED`) vẫn còn ❓
 * trong `doc/03-state-machine.md` mục 2.2 — `rule.StudyStateMachine.LINEAR_FLOW` chưa có nhánh
 * nào đi tới đây. Frontend dựng nút "Hủy ca" theo đề xuất ở `doc/06-rbac-matrix.md` mục 4 (T10),
 * backend vẫn là nơi chốt điều kiện.
 */
export type StudyStatus =
  | 'SCHEDULED' | 'UNREAD' | 'READING' | 'READ' | 'APPROVING' | 'APPROVED' | 'CANCELLED'

export type Modality = 'CT' | 'MR' | 'CR' | 'DX' | 'US'
export type Gender = 'M' | 'F' | 'O' | 'U'
export type DobPrecision = 'DAY' | 'MONTH' | 'YEAR'
export type PatientClass = 'INPATIENT' | 'OUTPATIENT'
export type SyncStatus = 'NOT_SYNCED' | 'SYNCED' | 'RESULT_SENT' | 'FAILED'
export type OrderSource = 'MANUAL' | 'HIS'
export type RoleCode = 'ADMIN' | 'CLINICIAN' | 'TECHNICIAN' | 'RADIOLOGIST' | 'APPROVER'
export type ReportStatus = 'DRAFT' | 'FINAL' | 'APPROVED' | 'RETURNED'
export type ReportOrigin = 'MANUAL' | 'AI_DRAFT' | 'AI_DRAFT_EDITED'

/** Loại mốc thời gian dùng để lọc worklist (`time_field` của `GET /studies`). */
export type TimeField = 'SCHEDULED' | 'ORDERED' | 'COMPLETED'

export type WorklistTab = 'PENDING' | 'DONE'

export interface UserRef {
  id: number
  username?: string
  fullName: string
}

export interface AppUser {
  id: number
  username: string
  fullName: string
  email: string
  departmentId: number | null
  roles: RoleCode[]
}

export interface Department {
  id: number
  code: string
  name: string
  parentId: number | null
  type: 'KHOA' | 'NHOM'
  sortOrder: number
}

/** Buồng (`GET /rooms`). `code` theo quy tắc `doc/17` mục 2: tầng + số phòng 2 chữ số, ví dụ `103`. */
export interface Room {
  id: number
  code: string
  floorNo: number
  departmentId: number
  /** Hết chỗ: mọi giường đang dùng đều có người (`rule.RoomOccupancyRule`). */
  isFull: boolean
}

/** Giường (`GET /rooms/{id}/beds`). `code` = `<mã buồng>.<số giường>`, ví dụ `103.2`. */
export interface Bed {
  id: number
  roomId: number
  code: string
  bedNo: number
  isOccupied: boolean
}

/** Giường trong cây khoa lâm sàng (`GET /wards`). */
export interface WardBed {
  id: number
  code: string
  bedNo: number
  isOccupied: boolean
  /** Số ca có phiếu ghi giường này hoặc của bệnh nhân đang nằm giường này (theo bộ lọc worklist). */
  studyCount: number
}

/** Buồng trong cây khoa lâm sàng. */
export interface WardRoom {
  id: number
  code: string
  floorNo: number
  isFull: boolean
  bedCount: number
  occupiedBedCount: number
  studyCount: number
  beds: WardBed[]
}

/** Khoa lâm sàng (Cấp cứu, Nội, Ngoại…) ở thanh bên trái worklist, kèm buồng, giường và số ca ở từng nút. */
export interface Ward {
  departmentId: number
  code: string
  name: string
  roomCount: number
  bedCount: number
  occupiedBedCount: number
  studyCount: number
  rooms: WardRoom[]
}

export interface Device {
  id: number
  code: string
  name: string
  modality: Modality
  departmentId: number
  aeTitle: string | null
}

export interface ServiceItem {
  id: number
  code: string
  name: string
  modality: Modality
  bodyPart: string
}

export interface Patient {
  id: number
  patientCode: string
  hisPatientId: string | null
  fullName: string
  dateOfBirth: string | null
  dobPrecision: DobPrecision
  /** Backend tính sẵn; `null` khi chưa có ngày sinh. */
  age: number | null
  /** `true` khi `dobPrecision` là YEAR hoặc MONTH → hiển thị dạng xấp xỉ "~68". */
  ageApproximate: boolean
  gender: Gender
  socialInsuranceNo: string | null
  phone: string | null
  address: string | null
  healthCheckCode: string | null
}

export interface ImagingOrder {
  id: number
  orderCode: string
  patientId: number
  visitCode: string | null
  source: OrderSource
  hisOrderId: string | null
  syncStatus: SyncStatus
  orderingDepartmentId: number
  orderingDoctorName: string
  patientClass: PatientClass
  room: string | null
  bed: string | null
  clinicalDiagnosis: string | null
  orderedAt: string
}

export interface Study {
  id: number
  accessionNumber: string
  orderId: number
  serviceItemId: number
  deviceId: number | null
  status: StudyStatus
  /** Khóa để mở OHIF bằng deep-link. API không bao giờ trả ảnh (R-02). */
  studyInstanceUid: string | null
  scheduledAt: string
  startedAt: string | null
  completedAt: string | null
  dueAt: string | null
  performedBy: UserRef | null
  readingUser: UserRef | null
  approvingUser: UserRef | null
}

/** Tóm tắt báo cáo hiện hành, nguồn duy nhất của kỹ thuật và kết luận (`02-erd.md` mục 10). */
export interface ReportSummary {
  version: number
  status: ReportStatus
  technique: string | null
  conclusion: string | null
}

export interface Report {
  id: number
  studyId: number
  version: number
  status: ReportStatus
  origin: ReportOrigin
  technique: string | null
  findings: string | null
  diagnosis: string | null
  conclusion: string | null
  recommendation: string | null
  createdBy: UserRef
  createdAt: string
  approvedBy: UserRef | null
  approvedAt: string | null
}

export interface StatusHistoryEntry {
  id: number
  studyId: number
  fromStatus: StudyStatus | null
  toStatus: StudyStatus
  changedBy: UserRef
  changedAt: string
  reason: string | null
  note: string | null
}

/** Một hàng worklist, backend ghép sẵn các bảng liên quan (`WorklistRow` trong openapi). */
export interface WorklistRow {
  study: Study
  order: ImagingOrder
  patient: Patient
  service: ServiceItem
  device: Device | null
  department: Department | null
  reportSummary: ReportSummary | null
}

/* ------------------------------------ Lịch sử khám theo bệnh nhân (IN-27, timeline) */

/** Phiên bản báo cáo mới nhất của một ca trong timeline. */
export interface TimelineReport {
  version: number
  status: ReportStatus
  technique: string | null
  findings: string | null
  diagnosis: string | null
  conclusion: string | null
  recommendation: string | null
  createdAt: string
  approvedAt: string | null
}

export interface TimelineStudy {
  studyId: number
  accessionNumber: string
  modality: Modality
  serviceName: string
  status: StudyStatus
  scheduledAt: string | null
  completedAt: string | null
  report: TimelineReport | null
}

export type ClinicalSource = 'SEED' | 'HIS' | 'MANUAL'

/** Dữ liệu lâm sàng hiện hành của một lần khám; `payload` còn nguyên JSON, phần hiển thị tự đọc (`parsePayload`). */
export interface TimelineClinical {
  versionNo: number
  source: ClinicalSource
  updatedAt: string | null
  updatedBy: string | null
  payload: Record<string, unknown>
}

/** Một lần khám = một chỉ định (`imaging_order`) cùng các ca chụp của nó. */
export interface TimelineEncounter {
  orderId: number
  orderCode: string
  visitCode: string | null
  orderedAt: string
  patientClass: PatientClass
  orderingDepartmentName: string
  orderingDoctorName: string | null
  clinicalDiagnosis: string | null
  room: string | null
  bed: string | null
  studies: TimelineStudy[]
  clinical: TimelineClinical | null
  /** D34: CLINICIAN không được xem phần lâm sàng của chỉ định không phải của mình. */
  clinicalRestricted: boolean
}

export interface PatientTimeline {
  patient: Patient
  encounters: TimelineEncounter[]
}

export interface PageMeta {
  page: number
  pageSize: number
  total: number
}

export interface Page<T> extends PageMeta {
  items: T[]
}

export interface StatusCounts {
  total: number
  byStatus: Record<StudyStatus, number>
}

export type AuditAction =
  | 'READ' | 'VIEW_IMAGE' | 'CREATE' | 'UPDATE' | 'DELETE' | 'STATUS_CHANGE'
  | 'LOGIN' | 'PRINT' | 'EXPORT' | 'LOGIN_FAILED' | 'ACCESS_DENIED'

export type AuditEntityType =
  | 'PATIENT' | 'IMAGING_ORDER' | 'STUDY' | 'REPORT' | 'CLINICAL_SNAPSHOT'
  | 'IDENTITY_CONFLICT' | 'APP_USER' | 'AUDIT_LOG' | 'BED_ASSIGNMENT'

export interface AuditLogEntry {
  id: number
  actorUserId: number | null
  actorUsername: string
  action: AuditAction
  entityType: AuditEntityType
  entityId: number | null
  patientId: number | null
  beforeValue: string | null
  afterValue: string | null
  ipAddress: string | null
  occurredAt: string
}

/* ---------------------------------- Lệch dữ liệu HIS ↔ RIS (identity_conflict) */

/** Cách xử lý một bản ghi lệch (`doc/04-his-ris-reconciliation.md` mục 2). */
export type ConflictResolution = 'PENDING' | 'KEEP_RIS' | 'TAKE_HIS' | 'MANUAL_EDIT'

/** Nguồn phát hiện lệch: so với HIS, hay do người dùng sửa tay. */
export type ConflictSource = 'HIS' | 'MANUAL'

/**
 * Một dòng lệch dữ liệu danh tính. Khóa đối chiếu và quy tắc xử lý ở
 * `doc/04-his-ris-reconciliation.md`; `fieldName` dùng **tên cột DB** (`date_of_birth`,
 * `full_name`, `gender`…) đúng như backend ghi vào `identity_conflict`.
 */
export interface IdentityConflict {
  id: number
  patientId: number | null
  orderId: number | null
  source: ConflictSource
  fieldName: string
  risValue: string | null
  hisValue: string | null
  detectedAt: string
  resolution: ConflictResolution
  resolvedBy: UserRef | null
  resolvedAt: string | null
}

/** Tên gọi của màn quản trị; cùng kiểu với `IdentityConflict`. */
export type IdentityConflictItem = IdentityConflict

export interface AdminUser {
  id: number
  username: string
  fullName: string
  email: string | null
  departmentId: number | null
  isActive: boolean
  createdAt: string
  roles: RoleCode[]
}

export interface AdminDepartment extends Department {
  isActive: boolean
}

export interface AdminDevice extends Device {
  stationName: string | null
  isActive: boolean
}

export interface AdminServiceItem extends ServiceItem {
  isActive: boolean
}

export interface AdminBedOccupant {
  assignmentId: number
  patientId: number
  patientCode: string
  patientName: string
  visitCode: string | null
  assignedAt: string
}

export interface AdminBedOverview extends Bed {
  isActive: boolean
  occupant: AdminBedOccupant | null
}

export interface AdminRoomOverview extends Room {
  isActive: boolean
  beds: AdminBedOverview[]
}
