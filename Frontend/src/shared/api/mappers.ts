/** Đổi DTO snake_case của API sang kiểu miền camelCase. Một chiều: API → app. */
import type {
  AppUser, Bed, Department, Device, IdentityConflict, ImagingOrder, Page, Patient, PatientTimeline, Report,
  ReportSummary, Room, ServiceItem, StatusCounts, StatusHistoryEntry, Study, StudyStatus, TimelineClinical,
  TimelineEncounter, TimelineReport, TimelineStudy, UserRef, Ward, WorklistRow,
} from '../lib/types'
import { STATUS_ORDER } from '../lib/status'
import type {
  BedDto, CurrentUserDto, DepartmentDto, DeviceDto, IdentityConflictDto, ImagingOrderDto, PageDto, PatientDto,
  PatientTimelineClinicalDto, PatientTimelineDto, PatientTimelineEncounterDto, PatientTimelineReportDto,
  PatientTimelineStudyDto, ReportDto, ReportSummaryDto, RoomDto, ServiceItemDto, StatusCountsDto,
  StatusHistoryEntryDto, StudyDto, UserRefDto, WardDto, WorklistRowDto,
} from './dto'

const nz = <T>(v: T | undefined | null): T | null => (v === undefined ? null : v)

export const toUserRef = (d: UserRefDto): UserRef => ({
  id: d.id,
  username: d.username,
  fullName: d.full_name,
})

const toUserRefOrFallback = (
  d: UserRefDto | null | undefined,
  fallbackId?: number | null,
  fallbackUsername?: string | null,
  labelPrefix = 'Người dùng',
): UserRef | null => {
  if (d != null) return toUserRef(d)
  if (fallbackId != null) {
    return {
      id: fallbackId,
      username: fallbackUsername ?? undefined,
      fullName: fallbackUsername ? `${labelPrefix} (${fallbackUsername})` : `${labelPrefix} #${fallbackId}`,
    }
  }
  return null
}

export const toAppUser = (d: CurrentUserDto): AppUser => ({
  id: d.id,
  username: d.username,
  fullName: d.full_name,
  email: d.email ?? '',
  departmentId: nz(d.department_id),
  roles: d.roles,
})

export const toDepartment = (d: DepartmentDto): Department => ({
  id: d.id,
  code: d.code,
  name: d.name,
  parentId: nz(d.parent_id),
  type: d.type,
  sortOrder: d.sort_order,
})

export const toRoom = (d: RoomDto): Room => ({
  id: d.id,
  code: d.code,
  floorNo: d.floor_no,
  departmentId: d.department_id,
  isFull: d.is_full,
})

export const toBed = (d: BedDto): Bed => ({
  id: d.id,
  roomId: d.room_id,
  code: d.code,
  bedNo: d.bed_no,
  isOccupied: d.is_occupied,
})

export const toWard = (d: WardDto): Ward => ({
  departmentId: d.department_id,
  code: d.code,
  name: d.name,
  roomCount: d.room_count,
  bedCount: d.bed_count,
  occupiedBedCount: d.occupied_bed_count,
  studyCount: d.study_count,
  rooms: d.rooms.map(r => ({
    id: r.id,
    code: r.code,
    floorNo: r.floor_no,
    isFull: r.is_full,
    bedCount: r.bed_count,
    occupiedBedCount: r.occupied_bed_count,
    studyCount: r.study_count,
    beds: r.beds.map(b => ({
      id: b.id, code: b.code, bedNo: b.bed_no, isOccupied: b.is_occupied, studyCount: b.study_count,
    })),
  })),
})

export const toDevice = (d: DeviceDto): Device => ({
  id: d.id,
  code: d.code,
  name: d.name,
  modality: d.modality,
  departmentId: d.department_id,
  aeTitle: nz(d.ae_title),
})

export const toServiceItem = (d: ServiceItemDto): ServiceItem => ({
  id: d.id,
  code: d.code,
  name: d.name,
  modality: d.modality,
  bodyPart: d.body_part ?? '',
})

export const toPatient = (d: PatientDto): Patient => ({
  id: d.id,
  patientCode: d.patient_code,
  hisPatientId: nz(d.his_patient_id),
  fullName: d.full_name,
  dateOfBirth: nz(d.date_of_birth),
  dobPrecision: d.dob_precision,
  age: nz(d.age),
  // Backend suy ra từ dob_precision; nếu thiếu thì tự suy để không hiển thị tuổi chính xác giả.
  ageApproximate: d.age_approximate ?? d.dob_precision !== 'DAY',
  gender: d.gender,
  socialInsuranceNo: nz(d.social_insurance_no),
  phone: nz(d.phone),
  address: nz(d.address),
  healthCheckCode: nz(d.health_check_code),
})

export const toImagingOrder = (d: ImagingOrderDto): ImagingOrder => ({
  id: d.id,
  orderCode: d.order_code,
  patientId: d.patient_id,
  visitCode: nz(d.visit_code),
  source: d.source,
  hisOrderId: nz(d.his_order_id),
  syncStatus: d.sync_status,
  orderingDepartmentId: d.ordering_department_id,
  orderingDoctorName: d.ordering_doctor_name,
  patientClass: d.patient_class,
  room: nz(d.room),
  bed: nz(d.bed),
  clinicalDiagnosis: nz(d.clinical_diagnosis),
  orderedAt: d.ordered_at,
})

export const toStudy = (d: StudyDto): Study => ({
  id: d.id,
  accessionNumber: d.accession_number,
  orderId: d.order_id,
  serviceItemId: d.service_item_id,
  deviceId: nz(d.device_id),
  status: d.status,
  studyInstanceUid: nz(d.study_instance_uid),
  scheduledAt: d.scheduled_at,
  startedAt: nz(d.started_at),
  completedAt: nz(d.completed_at),
  dueAt: nz(d.due_at),
  performedBy: toUserRefOrFallback(d.performed_by, d.performed_by_user_id, null, 'KTV'),
  readingUser: toUserRefOrFallback(d.reading_user, d.reading_user_id, null, 'BS CĐHA'),
  approvingUser: toUserRefOrFallback(d.approving_user, d.approving_user_id, null, 'BS duyệt'),
})

export const toReportSummary = (d: ReportSummaryDto | null | undefined): ReportSummary | null =>
  d == null ? null : {
    version: d.version,
    status: d.status,
    technique: nz(d.technique),
    conclusion: nz(d.conclusion),
  }

export const toReport = (d: ReportDto): Report => ({
  id: d.id,
  studyId: d.study_id,
  version: d.version,
  status: d.status,
  origin: d.origin,
  technique: nz(d.technique),
  findings: nz(d.findings),
  diagnosis: nz(d.diagnosis),
  conclusion: nz(d.conclusion),
  recommendation: nz(d.recommendation),
  createdBy: toUserRefOrFallback(d.created_by, d.created_by_user_id, null, 'BS CĐHA') ?? {
    id: 0,
    fullName: 'BS CĐHA',
  },
  createdAt: d.created_at,
  approvedBy: toUserRefOrFallback(d.approved_by, d.approved_by_user_id, null, 'BS duyệt'),
  approvedAt: nz(d.approved_at),
})

export const toStatusHistoryEntry = (d: StatusHistoryEntryDto): StatusHistoryEntry => ({
  id: d.id,
  studyId: d.study_id,
  fromStatus: nz(d.from_status),
  toStatus: d.to_status,
  changedBy: toUserRefOrFallback(
    d.changed_by,
    d.changed_by_user_id,
    d.changed_by_username,
    'Người thực hiện',
  ) ?? {
    id: 0,
    fullName: d.changed_by_username ?? 'Hệ thống',
  },
  changedAt: d.changed_at,
  reason: nz(d.reason),
  note: nz(d.note),
})

export const toWorklistRow = (d: WorklistRowDto): WorklistRow => {
  const raw = d as unknown as StudyDto & { current_report?: ReportSummaryDto | null }
  const studyDto = d.study ?? raw
  const reportSummaryDto = d.report_summary ?? raw.current_report ?? null
  return {
    study: toStudy(studyDto),
    order: toImagingOrder(d.order),
    patient: toPatient(d.patient),
    service: toServiceItem(d.service_item),
    device: d.device == null ? null : toDevice(d.device),
    department: d.department == null ? null : toDepartment(d.department),
    reportSummary: toReportSummary(reportSummaryDto),
  }
}

export const toPage = <D, T>(d: PageDto<D>, map: (item: D) => T): Page<T> => ({
  page: d.page,
  pageSize: d.page_size,
  total: d.total,
  items: d.items.map(map),
})

export const toStatusCounts = (d: StatusCountsDto): StatusCounts => {
  const byStatus = Object.fromEntries(
    STATUS_ORDER.map(s => [s, d.by_status[s] ?? 0]),
  ) as Record<StudyStatus, number>
  return { total: d.total, byStatus }
}

/**
 * Một dòng lệch dữ liệu HIS ↔ RIS. Backend trả `resolved_by` dạng object; chấp nhận cả dạng
 * phẳng `resolved_by_user_id` để không phụ thuộc một phía (giống {@link toStatusHistoryEntry}).
 */
export const toIdentityConflict = (d: IdentityConflictDto): IdentityConflict => ({
  id: d.id,
  patientId: nz(d.patient_id),
  orderId: nz(d.order_id),
  source: d.source,
  fieldName: d.field_name,
  risValue: nz(d.ris_value),
  hisValue: nz(d.his_value),
  detectedAt: d.detected_at,
  resolution: d.resolution,
  resolvedBy: toUserRefOrFallback(d.resolved_by, d.resolved_by_user_id, null, 'Người xử lý'),
  resolvedAt: nz(d.resolved_at),
})

/* ------------------------------------------- Lịch sử khám theo bệnh nhân (IN-27) */

const toTimelineReport = (d: PatientTimelineReportDto): TimelineReport => ({
  version: d.version,
  status: d.status,
  technique: nz(d.technique),
  findings: nz(d.findings),
  diagnosis: nz(d.diagnosis),
  conclusion: nz(d.conclusion),
  recommendation: nz(d.recommendation),
  createdAt: d.created_at,
  approvedAt: nz(d.approved_at),
})

const toTimelineStudy = (d: PatientTimelineStudyDto): TimelineStudy => ({
  studyId: d.study_id,
  accessionNumber: d.accession_number,
  modality: d.modality,
  serviceName: d.service_name,
  status: d.status,
  scheduledAt: nz(d.scheduled_at),
  completedAt: nz(d.completed_at),
  report: d.report == null ? null : toTimelineReport(d.report),
})

const toTimelineClinical = (d: PatientTimelineClinicalDto): TimelineClinical => ({
  versionNo: d.version_no,
  source: d.source,
  updatedAt: nz(d.updated_at),
  updatedBy: nz(d.updated_by),
  payload: d.payload ?? {},
})

const toTimelineEncounter = (d: PatientTimelineEncounterDto): TimelineEncounter => ({
  orderId: d.order_id,
  orderCode: d.order_code,
  visitCode: nz(d.visit_code),
  orderedAt: d.ordered_at,
  patientClass: d.patient_class,
  orderingDepartmentName: d.ordering_department_name ?? '',
  orderingDoctorName: nz(d.ordering_doctor_name),
  clinicalDiagnosis: nz(d.clinical_diagnosis),
  room: nz(d.room),
  bed: nz(d.bed),
  studies: (d.studies ?? []).map(toTimelineStudy),
  // Bị ẩn (D34) thì backend trả `clinical = null`; kể cả có lỡ kèm dữ liệu cũng không hiện.
  clinical: d.clinical_restricted === true || d.clinical == null ? null : toTimelineClinical(d.clinical),
  clinicalRestricted: d.clinical_restricted === true,
})

export const toPatientTimeline = (d: PatientTimelineDto): PatientTimeline => ({
  patient: toPatient(d.patient),
  encounters: (d.encounters ?? []).map(toTimelineEncounter),
})
