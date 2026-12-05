import type { WardRoom } from '@/shared/lib/types'

export interface Option {
  value: string
  label: string
}

/**
 * Options cho dropdown Buồng / Giường (2026-12-05: thay ô gõ tay).
 *
 * - Buồng lọc theo **khoa chỉ định** — mỗi khoa có danh mục buồng riêng (`GET /rooms`).
 * - Giường lấy theo buồng đang chọn.
 * - `imaging_order.room` / `bed` lưu **mã** dạng chuỗi. Dữ liệu cũ hoặc từ HIS có thể mang mã chưa có
 *   trong danh mục; khi đó vẫn giữ giá trị hiện tại thành một option "(ngoài danh mục)" để không
 *   âm thầm xóa mất dữ liệu khi người dùng mở form sửa.
 */
export function roomsOfDepartment(rooms: readonly WardRoom[], departmentId: number | string | null | undefined): WardRoom[] {
  if (departmentId == null || departmentId === '') return []
  const id = Number(departmentId)
  return rooms.filter(r => r.departmentId === id)
}

export function roomOptions(
  rooms: readonly WardRoom[],
  departmentId: number | string | null | undefined,
  current = '',
): Option[] {
  const out = roomsOfDepartment(rooms, departmentId).map(r => ({
    value: r.code,
    label: r.name === r.code ? r.code : `${r.name} (${r.code})`,
  }))
  return withCurrent(out, current)
}

export function bedOptions(
  rooms: readonly WardRoom[],
  departmentId: number | string | null | undefined,
  roomCode: string,
  current = '',
): Option[] {
  const room = roomsOfDepartment(rooms, departmentId).find(r => r.code === roomCode)
  const out = (room?.beds ?? []).map(b => ({ value: b.code, label: `Giường ${b.code}` }))
  return withCurrent(out, current)
}

function withCurrent(options: Option[], current: string): Option[] {
  const value = current.trim()
  if (!value || options.some(o => o.value === value)) return options
  return [...options, { value, label: `${value} (ngoài danh mục)` }]
}
