import { api } from '@/shared/api/client'
import type {
  BedDto, DepartmentDto, DeviceDto, PageDto, RoomDto, ServiceItemDto, StatusCountsDto, WorklistQueryDto,
  WorklistRowDto,
} from '@/shared/api/dto'
import {
  toBed, toDepartment, toDevice, toPage, toRoom, toServiceItem, toStatusCounts, toWorklistRow,
} from '@/shared/api/mappers'
import type {
  Bed, Department, Device, Modality, Page, PatientClass, Room, ServiceItem, StatusCounts, StudyStatus,
  TimeField, WorklistRow,
} from '@/shared/lib/types'

/** Bộ lọc worklist ở dạng kiểu miền; đổi sang query snake_case ngay dưới đây. */
export interface WorklistFilters {
  timeField: TimeField
  dateFrom: string
  dateTo: string
  /**
   * Trạng thái của tab đang xem (`tabStatuses`); rỗng nghĩa là không lọc trạng thái. Frontend không gửi
   * tham số `tab` — mỗi tab worklist là một danh sách `status`.
   */
  statuses: StudyStatus[]
  departmentIds: number[]
  deviceIds: number[]
  /** Rỗng nghĩa là mọi loại máy. */
  modalities: Modality[]
  serviceItemIds: number[]
  bodyParts: string[]
  patientClass: PatientClass | ''
  patientCode: string
  fullName: string
  visitCode: string
  orderCode: string
  page: number
  pageSize: number
  sort: string
}

export function toWorklistQuery(f: WorklistFilters): WorklistQueryDto {
  return {
    time_field: f.timeField,
    date_from: f.dateFrom || undefined,
    date_to: f.dateTo || undefined,
    status: f.statuses.length ? f.statuses : undefined,
    department_id: f.departmentIds.length ? f.departmentIds : undefined,
    device_id: f.deviceIds.length ? f.deviceIds : undefined,
    modality: f.modalities.length ? f.modalities : undefined,
    service_item_id: f.serviceItemIds.length ? f.serviceItemIds : undefined,
    body_part: f.bodyParts.length ? f.bodyParts : undefined,
    patient_class: f.patientClass || undefined,
    patient_code: f.patientCode.trim() || undefined,
    full_name: f.fullName.trim() || undefined,
    visit_code: f.visitCode.trim() || undefined,
    order_code: f.orderCode.trim() || undefined,
    page: f.page,
    page_size: f.pageSize,
    sort: f.sort || undefined,
  }
}

/** `GET /studies` — worklist (openapi `listStudies`). */
export async function fetchWorklist(filters: WorklistFilters, signal?: AbortSignal): Promise<Page<WorklistRow>> {
  const dto = await api.request<PageDto<WorklistRowDto>>({
    method: 'GET',
    path: '/studies',
    query: toWorklistQuery(filters) as Record<string, never>,
    signal,
  })
  return toPage(dto, toWorklistRow)
}

/** `GET /studies/status-counts` — số đếm theo nhóm trạng thái (IN-09). */
export async function fetchStatusCounts(signal?: AbortSignal): Promise<StatusCounts> {
  const dto = await api.request<StatusCountsDto>({ method: 'GET', path: '/studies/status-counts', signal })
  return toStatusCounts(dto)
}

/** Số dòng mỗi trang khi gom toàn bộ danh sách — bằng giới hạn của backend (`ServiceSupport.MAX_PAGE_SIZE`). */
const ALL_ROWS_PAGE_SIZE = 200
/** Trần số dòng một lần in / tải — bằng `ServiceSupport.MAX_EXPORT_ROWS` của backend. */
export const MAX_LIST_ROWS = 5000

/**
 * Mọi dòng worklist khớp bộ lọc (bỏ phân trang của bảng): gọi lần lượt từng trang 200 dòng vì backend cắt
 * `page_size` về 200. Dừng ở `MAX_LIST_ROWS` dòng để một lần tải không kéo cả cơ sở dữ liệu.
 */
export async function fetchAllWorklistRows(filters: WorklistFilters, signal?: AbortSignal): Promise<WorklistRow[]> {
  const rows: WorklistRow[] = []
  for (let page = 1; rows.length < MAX_LIST_ROWS; page++) {
    const res = await fetchWorklist({ ...filters, page, pageSize: ALL_ROWS_PAGE_SIZE }, signal)
    rows.push(...res.items)
    if (res.items.length === 0 || rows.length >= res.total) break
  }
  return rows.slice(0, MAX_LIST_ROWS)
}

/** `GET /studies/{id}` — một hàng worklist đã ghép sẵn. */
export async function fetchStudy(studyId: number, signal?: AbortSignal): Promise<WorklistRow> {
  const dto = await api.request<WorklistRowDto>({ method: 'GET', path: `/studies/${studyId}`, signal })
  return toWorklistRow(dto)
}

export async function fetchDepartments(signal?: AbortSignal): Promise<Department[]> {
  const dto = await api.request<DepartmentDto[]>({ method: 'GET', path: '/departments', signal })
  return dto.map(toDepartment)
}

/**
 * `GET /rooms` — buồng đang dùng (kèm cờ `is_full`), lọc theo khoa khi có `departmentId`.
 * Dùng cho ô chọn Khoa → Buồng → Giường (`doc/17-quan-ly-buong-giuong.md`).
 */
export async function fetchRooms(departmentId: number | null, signal?: AbortSignal): Promise<Room[]> {
  const dto = await api.request<RoomDto[]>({
    method: 'GET',
    path: '/rooms',
    query: departmentId == null ? undefined : { department_id: departmentId },
    signal,
  })
  return dto.map(toRoom)
}

/** `GET /rooms/{id}/beds` — giường đang dùng của một buồng (kèm cờ `is_occupied`). */
export async function fetchBeds(roomId: number, signal?: AbortSignal): Promise<Bed[]> {
  const dto = await api.request<BedDto[]>({ method: 'GET', path: `/rooms/${roomId}/beds`, signal })
  return dto.map(toBed)
}

export async function fetchDevices(signal?: AbortSignal): Promise<Device[]> {
  const dto = await api.request<DeviceDto[]>({ method: 'GET', path: '/devices', signal })
  return dto.map(toDevice)
}

export async function fetchServiceItems(signal?: AbortSignal): Promise<ServiceItem[]> {
  const dto = await api.request<ServiceItemDto[]>({ method: 'GET', path: '/service-items', signal })
  return dto.map(toServiceItem)
}
