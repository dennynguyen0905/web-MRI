/**
 * DTO đúng như `doc/api/openapi.yaml` trả về: JSON snake_case.
 * Chỉ dùng trong `shared/api` và `features/<ten>/api`; phần còn lại của app dùng kiểu miền
 * ở `shared/lib/types.ts`. Đổi tên trường ở `mappers.ts`.
 */
import type {
  ConflictResolution, ConflictSource, DobPrecision, Gender, Modality, OrderSource, PatientClass,
  ReportOrigin, ReportStatus, RoleCode, StudyStatus, SyncStatus,
} from '../lib/types'

export interface UserRefDto {
  id: number
  username?: string
  full_name: string
}

export interface CurrentUserDto {
  id: number
  username: string
  full_name: string
  email?: string
  department_id?: number | null
  roles: RoleCode[]
}

export interface LoginResponseDto {
  access_token: string
  token_type: string
  expires_in: number
  user: CurrentUserDto
}

export interface DepartmentDto {
  id: number
  code: string
  name: string
  parent_id: number | null
  type: 'KHOA' | 'NHOM'
  sort_order: number
}

export interface RoomDto {
  id: number
  code: string
  floor_no: number
  department_id: number
  is_full: boolean
}

export interface BedDto {
  id: number
  room_id: number
  code: string
  bed_no: number
  is_occupied: boolean
}

export interface BedAssignmentDto {
  id: number
  bed_id: number
  bed_code: string
  room_code: string
  patient_id: number
  visit_code: string | null
  assigned_at: string
  released_at: string | null
}

export interface DeviceDto {
  id: number
  code: string
  name: string
  modality: Modality
  department_id: number
  ae_title?: string | null
}

export interface ServiceItemDto {
  id: number
  code: string
  name: string
  modality: Modality
  body_part: string
}

export interface PatientDto {
  id: number
  patient_code: string
  his_patient_id?: string | null
  full_name: string
  date_of_birth?: string | null
  dob_precision: DobPrecision
  age?: number | null
  age_approximate?: boolean
  gender: Gender
  social_insurance_no?: string | null
  phone?: string | null
  address?: string | null
  health_check_code?: string | null
}

export interface ImagingOrderDto {
  id: number
  order_code: string
  patient_id: number
  visit_code?: string | null
  source: OrderSource
  his_order_id?: string | null
  sync_status: SyncStatus
  ordering_department_id: number
  ordering_doctor_name: string
  patient_class: PatientClass
  room?: string | null
  bed?: string | null
  clinical_diagnosis?: string | null
  ordered_at: string
}

export interface StudyDto {
  id: number
  accession_number: string
  order_id: number
  service_item_id: number
  device_id?: number | null
  status: StudyStatus
  study_instance_uid?: string | null
  scheduled_at: string
  started_at?: string | null
  completed_at?: string | null
  due_at?: string | null
  performed_by?: UserRefDto | null
  reading_user?: UserRefDto | null
  approving_user?: UserRefDto | null
  performed_by_user_id?: number | null
  reading_user_id?: number | null
  approving_user_id?: number | null
}

export interface ReportSummaryDto {
  version: number
  status: ReportStatus
  technique?: string | null
  conclusion?: string | null
}

export interface ReportDto {
  id: number
  study_id: number
  version: number
  status: ReportStatus
  origin: ReportOrigin
  technique?: string | null
  findings?: string | null
  diagnosis?: string | null
  conclusion?: string | null
  recommendation?: string | null
  created_by?: UserRefDto | null
  created_by_user_id?: number | null
  created_at: string
  approved_by?: UserRefDto | null
  approved_by_user_id?: number | null
  approved_at?: string | null
}

export interface ReportWriteDto {
  technique?: string | null
  findings?: string | null
  diagnosis?: string | null
  conclusion?: string | null
  recommendation?: string | null
}

export interface StatusHistoryEntryDto {
  id: number
  study_id: number
  from_status?: StudyStatus | null
  to_status: StudyStatus
  transition_code?: string | null
  changed_by?: UserRefDto | null
  changed_by_user_id?: number | null
  changed_by_username?: string | null
  changed_at: string
  reason?: string | null
  note?: string | null
}

export interface TransitionRequestDto {
  to_status: StudyStatus
  reason?: string | null
  note?: string | null
}

export interface TransitionResultDto {
  study: StudyDto
  history_entry: StatusHistoryEntryDto
  report?: ReportDto | null
}

export interface WorklistRowDto {
  study: StudyDto
  order: ImagingOrderDto
  patient: PatientDto
  service_item: ServiceItemDto
  device?: DeviceDto | null
  department?: DepartmentDto | null
  report_summary?: ReportSummaryDto | null
}

export interface PageDto<T> {
  page: number
  page_size: number
  total: number
  items: T[]
}

export interface StatusCountsDto {
  total: number
  by_status: Record<string, number>
}

export interface ClinicalSnapshotDto {
  order_id: number
  source: 'SEED' | 'HIS' | 'MANUAL'
  fetched_at: string
  payload: Record<string, unknown>
  /** Phiên bản hiện hành (V15); gửi lại làm `base_version` khi sửa. Backend cũ không trả thì coi là 1. */
  version_no?: number
  updated_at?: string | null
  updated_by?: string | null
}

/** Body của `PUT /imaging-orders/{id}/clinical-snapshot` — gửi đủ bốn phần sửa được. */
export interface ClinicalSnapshotUpdateDto {
  base_version: number
  overview: Record<string, string>
  labs: { ten: string; trang_thai: string }[]
  drugs: { ten: string; so_luong: number; don_vi: string }[]
  surgery: { ten: string; ngay?: string | null; ghi_chu?: string | null }[]
  change_note?: string | null
}

/** Một dòng của `GET /imaging-orders/{id}/clinical-snapshot/versions` (mới nhất trước). */
export interface ClinicalSnapshotVersionSummaryDto {
  version_no: number
  source: 'SEED' | 'HIS' | 'MANUAL'
  edited_at: string
  edited_by: string | null
  change_note: string | null
  current: boolean
}

/** `GET /imaging-orders/{id}/clinical-snapshot/versions/{versionNo}`. */
export interface ClinicalSnapshotVersionDto extends ClinicalSnapshotVersionSummaryDto {
  order_id: number
  payload: Record<string, unknown>
}

/* ------------------------------------------- Lịch sử khám theo bệnh nhân (IN-27) */

/** Phiên bản báo cáo mới nhất của một ca trong timeline (không có id/người tạo — chỉ để đọc). */
export interface PatientTimelineReportDto {
  version: number
  status: ReportStatus
  technique?: string | null
  findings?: string | null
  diagnosis?: string | null
  conclusion?: string | null
  recommendation?: string | null
  created_at: string
  approved_at?: string | null
}

export interface PatientTimelineStudyDto {
  study_id: number
  accession_number: string
  modality: Modality
  service_name: string
  status: StudyStatus
  scheduled_at?: string | null
  completed_at?: string | null
  report?: PatientTimelineReportDto | null
}

/** Dữ liệu lâm sàng hiện hành của một chỉ định; `payload` cùng cấu trúc `ClinicalSnapshotDto.payload`. */
export interface PatientTimelineClinicalDto {
  version_no: number
  source: 'SEED' | 'HIS' | 'MANUAL'
  updated_at?: string | null
  updated_by?: string | null
  payload: Record<string, unknown>
}

export interface PatientTimelineEncounterDto {
  order_id: number
  order_code: string
  visit_code?: string | null
  ordered_at: string
  patient_class: PatientClass
  ordering_department_name?: string | null
  ordering_doctor_name?: string | null
  clinical_diagnosis?: string | null
  room?: string | null
  bed?: string | null
  studies: PatientTimelineStudyDto[]
  clinical?: PatientTimelineClinicalDto | null
  /** `true` khi CLINICIAN xem chỉ định của bác sĩ khác (D34): `clinical` bị ẩn, đây không phải lỗi. */
  clinical_restricted?: boolean
}

/** `GET /patients/{id}/timeline`: mọi lần khám của bệnh nhân, mới nhất trước. */
export interface PatientTimelineDto {
  patient: PatientDto
  encounters: PatientTimelineEncounterDto[]
}

/** Tham số của `GET /studies` (openapi: operationId `listStudies`). */
export interface WorklistQueryDto {
  tab?: 'PENDING' | 'DONE'
  time_field?: string
  date_from?: string
  date_to?: string
  status?: StudyStatus[]
  department_id?: number[]
  device_id?: number[]
  /** Cây khoa lâm sàng: khoa chỉ định, buồng, giường — backend gộp OR thành một điều kiện vị trí. */
  ordering_department_id?: number[]
  room?: string[]
  bed?: string[]
  modality?: Modality
  patient_class?: PatientClass
  patient_code?: string
  full_name?: string
  visit_code?: string
  order_code?: string
  page?: number
  page_size?: number
  sort?: string
}

/**
 * Phản hồi của `POST /studies/{id}/images` — RIS chuyển file DICOM sang PACS (STOW-RS / REST của
 * Orthanc) rồi trả lại **đúng UID mà PACS ghi nhận**, không trả ảnh (R-02).
 *
 * [CHƯA CHỐT] Endpoint này là **đề xuất mới** kèm chức năng tải ảnh lên: `doc/api/openapi.yaml`
 * đã có contract nhưng backend chưa cài (xem `doc/07-pacs-dicom.md`). Mock server cài đúng hình
 * dạng dưới đây nên luồng chạy thử được ngay ở chế độ `mock`.
 */
export interface StudyImageUploadResultDto {
  study_id: number
  /** UID chính thức do PACS trả về; RIS ghi vào `studies.study_instance_uid`. */
  study_instance_uid: string | null
  /** Số ảnh (SOP Instance) PACS đã nhận trong lần tải này. */
  instances_received: number
  /** Số chuỗi ảnh (series) phân biệt được. */
  series_received: number
  /** Số file bị PACS từ chối, kèm lý do. */
  rejected: { filename: string; reason: string }[]
  /** Trạng thái ca sau khi nhận ảnh (backend có thể tự chuyển T2 hoặc để người dùng bấm). */
  study_status?: StudyStatus
}

/* ----------------------------------------------------- Admin & Audit DTOs */

export type AuditActionDto =
  | 'READ' | 'VIEW_IMAGE' | 'CREATE' | 'UPDATE' | 'DELETE' | 'STATUS_CHANGE'
  | 'LOGIN' | 'PRINT' | 'EXPORT' | 'LOGIN_FAILED' | 'ACCESS_DENIED'

export type AuditEntityTypeDto =
  | 'PATIENT' | 'IMAGING_ORDER' | 'STUDY' | 'REPORT' | 'CLINICAL_SNAPSHOT'
  | 'IDENTITY_CONFLICT' | 'APP_USER' | 'AUDIT_LOG' | 'BED_ASSIGNMENT'

export interface AuditLogDto {
  id: number
  actor_user_id?: number | null
  actor_username: string
  action: AuditActionDto
  entity_type: AuditEntityTypeDto
  entity_id?: number | null
  patient_id?: number | null
  before_value?: string | null
  after_value?: string | null
  ip_address?: string | null
  occurred_at: string
}


/** Bí danh giữ tương thích với màn quản trị; nguồn thật ở `lib/types.ts`. */
export type ConflictSourceDto = ConflictSource
export type ConflictResolutionDto = ConflictResolution

/** `GET /identity-conflicts` — một dòng lệch dữ liệu HIS ↔ RIS. */
export interface IdentityConflictDto {
  id: number
  patient_id?: number | null
  order_id?: number | null
  source: ConflictSource
  field_name: string
  ris_value?: string | null
  his_value?: string | null
  detected_at: string
  resolution: ConflictResolution
  resolved_by?: UserRefDto | null
  resolved_by_user_id?: number | null
  resolved_at?: string | null
}

/** Body của `POST /identity-conflicts/{id}/resolution`. */
export interface ConflictResolutionRequestDto {
  resolution: Exclude<ConflictResolution, 'PENDING'>
  manual_value?: string | null
  note?: string | null
}

/** Tham số lọc của `GET /identity-conflicts`. */
export interface ConflictQueryDto {
  resolution?: ConflictResolution
  source?: ConflictSource
  field_name?: string
  patient_id?: number
  detected_from?: string
  detected_to?: string
  page?: number
  page_size?: number
  sort?: string
}

export interface AdminUserDto {
  id: number
  username: string
  full_name: string
  email?: string | null
  department_id?: number | null
  is_active: boolean
  created_at: string
  roles: RoleCode[]
}

export interface AdminDepartmentDto extends DepartmentDto {
  is_active: boolean
}

export interface AdminDeviceDto extends DeviceDto {
  station_name?: string | null
  is_active: boolean
}

export interface AdminServiceItemDto extends ServiceItemDto {
  is_active: boolean
}

export interface AdminBedOccupantDto {
  assignment_id: number
  patient_id: number
  patient_code: string
  patient_name: string
  visit_code?: string | null
  assigned_at: string
}

export interface AdminBedOverviewDto extends BedDto {
  is_active: boolean
  occupant?: AdminBedOccupantDto | null
}

export interface AdminRoomOverviewDto extends RoomDto {
  is_active: boolean
  beds: AdminBedOverviewDto[]
}

/** `GET /wards` — giường trong cây khoa lâm sàng. */
export interface WardBedDto {
  id: number
  code: string
  bed_no: number
  is_occupied: boolean
  study_count: number
}

/** `GET /wards` — buồng trong cây khoa lâm sàng. */
export interface WardRoomDto {
  id: number
  code: string
  floor_no: number
  is_full: boolean
  bed_count: number
  occupied_bed_count: number
  study_count: number
  beds: WardBedDto[]
}

/** `GET /wards` — một khoa lâm sàng (Cấp cứu, Nội, Ngoại…) kèm buồng, giường và số ca ở từng nút. */
export interface WardDto {
  department_id: number
  code: string
  name: string
  room_count: number
  bed_count: number
  occupied_bed_count: number
  study_count: number
  rooms: WardRoomDto[]
}
