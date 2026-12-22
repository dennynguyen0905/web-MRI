import { api } from '@/shared/api/client'
import type {
  BedDto, DepartmentDto, DeviceDto, PageDto, RoomDto, ServiceItemDto, StatusCountsDto, WardDto, WorklistQueryDto,
  WorklistRowDto,
} from '@/shared/api/dto'
import {
  toBed, toDepartment, toDevice, toPage, toRoom, toServiceItem, toStatusCounts, toWard, toWorklistRow,
} from '@/shared/api/mappers'
import type {
  Bed, Department, Device, Modality, Page, PatientClass, Room, ServiceItem, StatusCounts, StudyStatus,
  TimeField, Ward, WorklistRow, WorklistTab,
} from '@/shared/lib/types'

/** Bộ lọc worklist ở dạng kiểu miền; đổi sang query snake_case ngay dưới đây. */
export interface WorklistFilters {
  /** Bỏ trống nghĩa là lấy cả hai tab — dùng cho bảng "ca khác của cùng bệnh nhân". */
  tab: WorklistTab | ''
  timeField: TimeField
  dateFrom: string
  dateTo: string
  statuses: StudyStatus[]
  departmentIds: number[]
  deviceIds: number[]
  /**
   * Cây khoa lâm sàng (Cấp cứu, Nội, Ngoại…): khoa chỉ định, mã buồng (`103`), mã giường (`103.2`) đã
   * tích. Backend gộp ba danh sách bằng OR — ca khớp khi phiếu thuộc bất kỳ khoa/buồng/giường nào.
   */
  wardDepartmentIds: number[]
  rooms: string[]
  beds: string[]
  modality: Modality | ''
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
    tab: f.tab || undefined,
    time_field: f.timeField,
    date_from: f.dateFrom || undefined,
    date_to: f.dateTo || undefined,
    status: f.statuses.length ? f.statuses : undefined,
    department_id: f.departmentIds.length ? f.departmentIds : undefined,
    device_id: f.deviceIds.length ? f.deviceIds : undefined,
    ordering_department_id: f.wardDepartmentIds.length ? f.wardDepartmentIds : undefined,
    room: f.rooms.length ? f.rooms : undefined,
    bed: f.beds.length ? f.beds : undefined,
    modality: f.modality || undefined,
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

/**
 * `GET /wards` — cây khoa lâm sàng (Khoa → Buồng → Giường) kèm số ca ở từng nút. Gửi cùng bộ lọc với
 * worklist trừ vị trí (vị trí là chiều nhóm của cây) và phân trang, sắp xếp.
 */
export async function fetchWards(filters: WorklistFilters, signal?: AbortSignal): Promise<Ward[]> {
  const query: WorklistQueryDto = {
    ...toWorklistQuery({ ...filters, wardDepartmentIds: [], rooms: [], beds: [] }),
    page: undefined,
    page_size: undefined,
    sort: undefined,
  }
  const dto = await api.request<WardDto[]>({ method: 'GET', path: '/wards', query: { ...query }, signal })
  return dto.map(toWard)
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
