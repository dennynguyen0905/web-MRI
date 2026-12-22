import { useAsync } from '@/shared/hooks/useAsync'
import type { Bed, Department, Device, Page, Room, ServiceItem, StatusCounts, Ward, WorklistRow } from '@/shared/lib/types'
import {
  fetchBeds, fetchDepartments, fetchDevices, fetchRooms, fetchServiceItems, fetchStatusCounts, fetchWards, fetchWorklist,
  type WorklistFilters,
} from '../api/worklistApi'

/**
 * Component chỉ dùng các hook trong file này, không gọi thẳng tầng api (`doc/15` mục 7).
 */
/**
 * `reloadKey` phải là tham số riêng: bộ lọc được so sánh bằng nội dung (JSON), nên nếu nhét
 * một số đếm vào trong `filters` thì nó sẽ bị gửi lên API như một tham số lọc. Tăng `reloadKey`
 * sau mỗi lần ghi (chuyển trạng thái, lưu báo cáo) để danh sách lấy lại dữ liệu mới.
 */
export function useWorklist(filters: WorklistFilters, reloadKey: number) {
  return useAsync<Page<WorklistRow>>(
    signal => fetchWorklist(filters, signal),
    [JSON.stringify(filters), reloadKey],
  )
}

/**
 * Cây khoa lâm sàng (`GET /wards`) theo cùng bộ lọc với worklist — số ca ở từng nút đổi theo tab, trạng
 * thái, máy, thời gian, tìm kiếm. Vị trí đang chọn không làm đổi cây (đã bỏ trong `fetchWards`).
 */
export function useWards(filters: WorklistFilters, reloadKey: number) {
  const key = JSON.stringify({ ...filters, wardDepartmentIds: [], rooms: [], beds: [], page: 1, pageSize: 0, sort: '' })
  return useAsync<Ward[]>(signal => fetchWards(filters, signal), [key, reloadKey])
}

export function useStatusCounts(reloadKey: number) {
  return useAsync<StatusCounts>(signal => fetchStatusCounts(signal), [reloadKey])
}

export interface ReferenceData {
  departments: Department[]
  devices: Device[]
  serviceItems: ServiceItem[]
}

/** Dữ liệu tham chiếu cho cây máy và các select của bộ lọc; tải một lần. */
export function useReferenceData() {
  return useAsync<ReferenceData>(
    async signal => {
      const [departments, devices, serviceItems] = await Promise.all([
        fetchDepartments(signal),
        fetchDevices(signal),
        fetchServiceItems(signal),
      ])
      return { departments, devices, serviceItems }
    },
    [],
  )
}

/**
 * Buồng của một khoa cho ô chọn Khoa → Buồng → Giường (`doc/17`). Chỉ gọi API khi `enabled` và đã
 * có khoa. `reloadKey` tăng mỗi lần mở hộp thoại để cờ hết chỗ luôn mới — người khác có thể vừa xếp
 * giường cuối cùng của buồng.
 */
export function useRooms(departmentId: number | null, enabled: boolean, reloadKey = 0) {
  return useAsync<Room[]>(
    signal => fetchRooms(departmentId, signal),
    [departmentId, reloadKey],
    { enabled: enabled && departmentId != null },
  )
}

/**
 * Toàn bộ danh mục buồng (không lọc khoa). Dùng để nói rõ "khoa nào mới có buồng" khi khoa chỉ định
 * chưa khai báo buồng nào — **không** dùng để cho chọn buồng của khoa khác: backend chặn việc đó
 * (`422 ROOM_NOT_IN_DEPARTMENT`, `service/impl/BedAssignmentServiceImpl`).
 */
export function useAllRooms(enabled: boolean, reloadKey = 0) {
  return useAsync<Room[]>(signal => fetchRooms(null, signal), [reloadKey], { enabled })
}

/** Giường của một buồng; xem {@link useRooms} về `enabled` và `reloadKey`. */
export function useBeds(roomId: number | null, enabled: boolean, reloadKey = 0) {
  return useAsync<Bed[]>(
    signal => fetchBeds(roomId!, signal),
    [roomId, reloadKey],
    { enabled: enabled && roomId != null },
  )
}
