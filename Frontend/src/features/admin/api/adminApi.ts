import { api } from '@/shared/api/client'
import type {
  AdminBedOverviewDto, AdminDepartmentDto, AdminDeviceDto, AdminRoomOverviewDto, AdminServiceItemDto,
  AdminUserDto, AuditLogDto, BedAssignmentDto, ConflictResolutionDto, ConflictResolutionRequestDto,
  IdentityConflictDto, PageDto,
} from '@/shared/api/dto'
import { toPage, toUserRef } from '@/shared/api/mappers'
import type {
  AdminBedOverview, AdminDepartment, AdminDevice, AdminRoomOverview, AdminServiceItem, AdminUser,
  AuditAction, AuditEntityType, AuditLogEntry, ConflictResolution, ConflictSource, IdentityConflictItem,
  Modality, Page, RoleCode,
} from '@/shared/lib/types'

const nz = <T>(v: T | undefined | null): T | null => (v === undefined ? null : v)

const toAdminUser = (d: AdminUserDto): AdminUser => ({
  id: d.id,
  username: d.username,
  fullName: d.full_name,
  email: nz(d.email),
  departmentId: nz(d.department_id),
  isActive: d.is_active,
  createdAt: d.created_at,
  roles: d.roles,
})

const toAdminDepartment = (d: AdminDepartmentDto): AdminDepartment => ({
  id: d.id,
  code: d.code,
  name: d.name,
  parentId: nz(d.parent_id),
  type: d.type,
  sortOrder: d.sort_order,
  isActive: d.is_active,
})

const toAdminDevice = (d: AdminDeviceDto): AdminDevice => ({
  id: d.id,
  code: d.code,
  name: d.name,
  modality: d.modality,
  departmentId: d.department_id,
  aeTitle: nz(d.ae_title),
  stationName: nz(d.station_name),
  isActive: d.is_active,
})

const toAdminServiceItem = (d: AdminServiceItemDto): AdminServiceItem => ({
  id: d.id,
  code: d.code,
  name: d.name,
  modality: d.modality,
  bodyPart: d.body_part ?? '',
  isActive: d.is_active,
})

const toAdminBedOverview = (d: AdminBedOverviewDto): AdminBedOverview => ({
  id: d.id,
  roomId: d.room_id,
  code: d.code,
  bedNo: d.bed_no,
  isActive: d.is_active,
  isOccupied: d.is_occupied,
  occupant: d.occupant
    ? {
        assignmentId: d.occupant.assignment_id,
        patientId: d.occupant.patient_id,
        patientCode: d.occupant.patient_code,
        patientName: d.occupant.patient_name,
        visitCode: nz(d.occupant.visit_code),
        assignedAt: d.occupant.assigned_at,
      }
    : null,
})

const toAdminRoomOverview = (d: AdminRoomOverviewDto): AdminRoomOverview => ({
  id: d.id,
  code: d.code,
  floorNo: d.floor_no,
  departmentId: d.department_id,
  isActive: d.is_active,
  isFull: d.is_full,
  beds: (d.beds ?? []).map(toAdminBedOverview),
})

const toIdentityConflict = (d: IdentityConflictDto): IdentityConflictItem => ({
  id: d.id,
  patientId: nz(d.patient_id),
  orderId: nz(d.order_id),
  source: d.source,
  fieldName: d.field_name,
  risValue: nz(d.ris_value),
  hisValue: nz(d.his_value),
  detectedAt: d.detected_at,
  resolution: d.resolution,
  resolvedBy: d.resolved_by ? toUserRef(d.resolved_by) : null,
  resolvedAt: nz(d.resolved_at),
})

const toAuditLog = (d: AuditLogDto): AuditLogEntry => ({
  id: d.id,
  actorUserId: nz(d.actor_user_id),
  actorUsername: d.actor_username,
  action: d.action,
  entityType: d.entity_type,
  entityId: nz(d.entity_id),
  patientId: nz(d.patient_id),
  beforeValue: nz(d.before_value),
  afterValue: nz(d.after_value),
  ipAddress: nz(d.ip_address),
  occurredAt: d.occurred_at,
})

/* --------------------------------------------------------------- Users */

export interface AdminUserFilter {
  q?: string
  role?: RoleCode | ''
  departmentId?: number | null
  isActive?: boolean | null
}

export async function fetchAdminUsers(filter: AdminUserFilter = {}, signal?: AbortSignal): Promise<AdminUser[]> {
  const res = await api.request<AdminUserDto[]>({
    method: 'GET',
    path: '/admin/users',
    query: {
      q: filter.q || undefined,
      role: filter.role || undefined,
      department_id: filter.departmentId ?? undefined,
      is_active: filter.isActive == null ? undefined : String(filter.isActive),
    },
    signal,
  })
  return res.map(toAdminUser)
}

export async function createAdminUser(input: {
  username: string
  password: string
  fullName: string
  email?: string | null
  departmentId?: number | null
  roles: RoleCode[]
  isActive?: boolean
}): Promise<AdminUser> {
  const res = await api.request<AdminUserDto>({
    method: 'POST',
    path: '/admin/users',
    body: {
      username: input.username,
      password: input.password,
      full_name: input.fullName,
      email: input.email ?? null,
      department_id: input.departmentId ?? null,
      roles: input.roles,
      is_active: input.isActive ?? true,
    },
  })
  return toAdminUser(res)
}

export async function updateAdminUser(
  id: number,
  input: {
    fullName?: string
    email?: string | null
    departmentId?: number | null
    clearDepartment?: boolean
    roles?: RoleCode[]
    isActive?: boolean
  },
): Promise<AdminUser> {
  const res = await api.request<AdminUserDto>({
    method: 'PATCH',
    path: `/admin/users/${id}`,
    body: {
      full_name: input.fullName,
      email: input.email,
      department_id: input.departmentId,
      clear_department: input.clearDepartment,
      roles: input.roles,
      is_active: input.isActive,
    },
  })
  return toAdminUser(res)
}

export async function resetAdminUserPassword(id: number, newPassword: string): Promise<void> {
  await api.request<void>({
    method: 'POST',
    path: `/admin/users/${id}/reset-password`,
    body: { new_password: newPassword },
  })
}

/* ------------------------------------------------------------- Catalogs */

export async function fetchAdminDepartments(signal?: AbortSignal): Promise<AdminDepartment[]> {
  const res = await api.request<AdminDepartmentDto[]>({ method: 'GET', path: '/admin/departments', signal })
  return res.map(toAdminDepartment)
}

export async function createAdminDepartment(input: {
  code: string
  name: string
  parentId: number | null
  type: 'KHOA' | 'NHOM'
  sortOrder?: number
  isActive?: boolean
}): Promise<AdminDepartment> {
  const res = await api.request<AdminDepartmentDto>({
    method: 'POST',
    path: '/admin/departments',
    body: {
      code: input.code,
      name: input.name,
      parent_id: input.parentId,
      type: input.type,
      sort_order: input.sortOrder ?? 0,
      is_active: input.isActive ?? true,
    },
  })
  return toAdminDepartment(res)
}

export async function updateAdminDepartment(
  id: number,
  input: {
    name?: string
    parentId?: number | null
    clearParent?: boolean
    type?: 'KHOA' | 'NHOM'
    sortOrder?: number
    isActive?: boolean
  },
): Promise<AdminDepartment> {
  const res = await api.request<AdminDepartmentDto>({
    method: 'PATCH',
    path: `/admin/departments/${id}`,
    body: {
      name: input.name,
      parent_id: input.parentId,
      clear_parent: input.clearParent,
      type: input.type,
      sort_order: input.sortOrder,
      is_active: input.isActive,
    },
  })
  return toAdminDepartment(res)
}

export async function fetchAdminDevices(signal?: AbortSignal): Promise<AdminDevice[]> {
  const res = await api.request<AdminDeviceDto[]>({ method: 'GET', path: '/admin/devices', signal })
  return res.map(toAdminDevice)
}

export async function createAdminDevice(input: {
  code: string
  name: string
  modality: Modality
  departmentId: number
  aeTitle?: string | null
  stationName?: string | null
  isActive?: boolean
}): Promise<AdminDevice> {
  const res = await api.request<AdminDeviceDto>({
    method: 'POST',
    path: '/admin/devices',
    body: {
      code: input.code,
      name: input.name,
      modality: input.modality,
      department_id: input.departmentId,
      ae_title: input.aeTitle ?? null,
      station_name: input.stationName ?? null,
      is_active: input.isActive ?? true,
    },
  })
  return toAdminDevice(res)
}

export async function updateAdminDevice(
  id: number,
  input: {
    name?: string
    modality?: Modality
    departmentId?: number
    aeTitle?: string | null
    stationName?: string | null
    isActive?: boolean
  },
): Promise<AdminDevice> {
  const res = await api.request<AdminDeviceDto>({
    method: 'PATCH',
    path: `/admin/devices/${id}`,
    body: {
      name: input.name,
      modality: input.modality,
      department_id: input.departmentId,
      ae_title: input.aeTitle,
      station_name: input.stationName,
      is_active: input.isActive,
    },
  })
  return toAdminDevice(res)
}

export async function fetchAdminServiceItems(signal?: AbortSignal): Promise<AdminServiceItem[]> {
  const res = await api.request<AdminServiceItemDto[]>({ method: 'GET', path: '/admin/service-items', signal })
  return res.map(toAdminServiceItem)
}

export async function createAdminServiceItem(input: {
  code: string
  name: string
  modality: Modality
  bodyPart?: string | null
  isActive?: boolean
}): Promise<AdminServiceItem> {
  const res = await api.request<AdminServiceItemDto>({
    method: 'POST',
    path: '/admin/service-items',
    body: {
      code: input.code,
      name: input.name,
      modality: input.modality,
      body_part: input.bodyPart ?? null,
      is_active: input.isActive ?? true,
    },
  })
  return toAdminServiceItem(res)
}

export async function updateAdminServiceItem(
  id: number,
  input: {
    name?: string
    modality?: Modality
    bodyPart?: string | null
    isActive?: boolean
  },
): Promise<AdminServiceItem> {
  const res = await api.request<AdminServiceItemDto>({
    method: 'PATCH',
    path: `/admin/service-items/${id}`,
    body: {
      name: input.name,
      modality: input.modality,
      body_part: input.bodyPart,
      is_active: input.isActive,
    },
  })
  return toAdminServiceItem(res)
}

export async function fetchAdminRooms(departmentId?: number | null, signal?: AbortSignal): Promise<AdminRoomOverview[]> {
  const res = await api.request<AdminRoomOverviewDto[]>({
    method: 'GET',
    path: '/admin/rooms',
    query: { department_id: departmentId ?? undefined },
    signal,
  })
  return res.map(toAdminRoomOverview)
}

export async function createAdminRoom(input: {
  code: string
  departmentId: number
  initialBedCount?: number
  isActive?: boolean
}): Promise<AdminRoomOverview> {
  const res = await api.request<AdminRoomOverviewDto>({
    method: 'POST',
    path: '/admin/rooms',
    body: {
      code: input.code,
      department_id: input.departmentId,
      initial_bed_count: input.initialBedCount ?? 4,
      is_active: input.isActive ?? true,
    },
  })
  return toAdminRoomOverview(res)
}

export async function updateAdminRoom(
  id: number,
  input: { departmentId?: number; isActive?: boolean },
): Promise<AdminRoomOverview> {
  const res = await api.request<AdminRoomOverviewDto>({
    method: 'PATCH',
    path: `/admin/rooms/${id}`,
    body: {
      department_id: input.departmentId,
      is_active: input.isActive,
    },
  })
  return toAdminRoomOverview(res)
}

export async function createAdminBed(roomId: number, bedNo: number): Promise<AdminBedOverview> {
  const res = await api.request<AdminBedOverviewDto>({
    method: 'POST',
    path: `/admin/rooms/${roomId}/beds`,
    body: { bed_no: bedNo, is_active: true },
  })
  return toAdminBedOverview(res)
}

export async function updateAdminBed(id: number, isActive: boolean): Promise<AdminBedOverview> {
  const res = await api.request<AdminBedOverviewDto>({
    method: 'PATCH',
    path: `/admin/beds/${id}`,
    body: { is_active: isActive },
  })
  return toAdminBedOverview(res)
}

export async function releaseOccupiedBed(bedId: number): Promise<BedAssignmentDto> {
  return api.request<BedAssignmentDto>({
    method: 'POST',
    path: `/beds/${bedId}/release`,
  })
}

/* ----------------------------------------------------- Identity Conflicts */

export interface ConflictQuery {
  resolution?: ConflictResolution | ''
  source?: ConflictSource | ''
  fieldName?: string
  patientId?: number | null
  page?: number
  pageSize?: number
}

export async function fetchIdentityConflicts(
  query: ConflictQuery = {},
  signal?: AbortSignal,
): Promise<Page<IdentityConflictItem>> {
  const res = await api.request<PageDto<IdentityConflictDto>>({
    method: 'GET',
    path: '/identity-conflicts',
    query: {
      resolution: query.resolution || undefined,
      source: query.source || undefined,
      field_name: query.fieldName || undefined,
      patient_id: query.patientId ?? undefined,
      page: query.page ?? 1,
      page_size: query.pageSize ?? 20,
    },
    signal,
  })
  return toPage(res, toIdentityConflict)
}

export async function resolveIdentityConflict(
  id: number,
  input: {
    resolution: Exclude<ConflictResolutionDto, 'PENDING'>
    manualValue?: string | null
    note?: string | null
  },
): Promise<IdentityConflictItem> {
  const body: ConflictResolutionRequestDto = {
    resolution: input.resolution,
    manual_value: input.manualValue ?? null,
    note: input.note ?? null,
  }
  const res = await api.request<IdentityConflictDto>({
    method: 'POST',
    path: `/identity-conflicts/${id}/resolution`,
    body,
  })
  return toIdentityConflict(res)
}

/* ------------------------------------------------------------- Audit Logs */

export interface AuditLogQuery {
  patientId?: number | null
  actorUserId?: number | null
  action?: AuditAction | ''
  entityType?: AuditEntityType | ''
  entityId?: number | null
  occurredFrom?: string
  occurredTo?: string
  page?: number
  pageSize?: number
}

export async function fetchAuditLogs(
  query: AuditLogQuery = {},
  signal?: AbortSignal,
): Promise<Page<AuditLogEntry>> {
  const res = await api.request<PageDto<AuditLogDto>>({
    method: 'GET',
    path: '/audit-logs',
    query: {
      patient_id: query.patientId ?? undefined,
      actor_user_id: query.actorUserId ?? undefined,
      action: query.action || undefined,
      entity_type: query.entityType || undefined,
      entity_id: query.entityId ?? undefined,
      occurred_from: query.occurredFrom || undefined,
      occurred_to: query.occurredTo || undefined,
      page: query.page ?? 1,
      page_size: query.pageSize ?? 20,
    },
    signal,
  })
  return toPage(res, toAuditLog)
}
